//! MSI (meses sin intereses): an interest-free instalment plan on a credit card.
//!
//! A card charge converted to MSI becomes a zero-rate loan liability, and the
//! card gets a matching credit so its balance matches the bank, which only
//! bills one instalment a month. On each due date the instalment is posted as
//! a card withdrawal tagged as the loan's payment, so the card statement and
//! the loan both move like the real ones. The original charge keeps its
//! category: the purchase is spend at origin.

use std::collections::HashMap;
use std::sync::Arc;

use anyhow::{anyhow, Result};
use chrono::{DateTime, NaiveDate, TimeZone, Utc};
use rust_decimal::prelude::ToPrimitive;
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use wealthfolio_core::accounts::{account_types, AccountRepositoryTrait};
use wealthfolio_core::activities::{Activity, ActivityServiceTrait, NewActivity};
use wealthfolio_core::assets::loan::{
    InstalmentStatus, InterestMethod, LoanFrequency, LoanSchedule, LoanSetup, PaymentLink,
    PaymentTarget,
};
use wealthfolio_core::assets::{
    AlternativeAssetServiceTrait, AlternativeHolding, AssetKind, CreateAlternativeAssetRequest,
};
use wealthfolio_core::taxonomies::TaxonomyServiceTrait;
use wealthfolio_core::utils::time_utils::activity_date_in_user_timezone;

use crate::activity_assignments::ActivityTaxonomyAssignmentService;
use crate::error::refuse;

const SPENDING_TAXONOMY: &str = "spending_categories";
/// Category that keeps MSI bookkeeping out of spending reports; created when missing.
const MSI_CATEGORY_NAME: &str = "MSI payments";
pub const MSI_KEY: &str = "msi";

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertInput {
    pub activity_id: String,
    pub months: u32,
    pub first_due: NaiveDate,
    /// Loan name; defaults to the charge's note.
    pub name: Option<String>,
    /// The bank's instalment; the last one takes the remainder. Omitted, the
    /// smallest cent amount that settles the charge in `months`.
    #[serde(default)]
    pub monthly: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertResult {
    pub loan_id: String,
    pub financing_activity_id: String,
}

/// What a charge is called: its description, or its note on rows from before
/// descriptions existed.
fn charge_text(description: Option<&str>, notes: Option<&str>) -> Option<String> {
    [description, notes]
        .into_iter()
        .flatten()
        .map(str::trim)
        .find(|text| !text.is_empty())
        .map(str::to_string)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Candidate {
    pub activity_id: String,
    pub account_id: String,
    pub account_name: String,
    pub date: NaiveDate,
    pub amount: f64,
    pub currency: String,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PostedInstalment {
    pub loan_id: String,
    pub loan_name: String,
    pub due_date: NaiveDate,
    pub amount: f64,
    pub activity_id: String,
}

pub struct MsiService {
    activity_service: Arc<dyn ActivityServiceTrait + Send + Sync>,
    account_repo: Arc<dyn AccountRepositoryTrait>,
    alternative_assets: Arc<dyn AlternativeAssetServiceTrait + Send + Sync>,
    assignments: Arc<ActivityTaxonomyAssignmentService>,
    taxonomy_service: Arc<dyn TaxonomyServiceTrait>,
}

impl MsiService {
    pub fn new(
        activity_service: Arc<dyn ActivityServiceTrait + Send + Sync>,
        account_repo: Arc<dyn AccountRepositoryTrait>,
        alternative_assets: Arc<dyn AlternativeAssetServiceTrait + Send + Sync>,
        assignments: Arc<ActivityTaxonomyAssignmentService>,
        taxonomy_service: Arc<dyn TaxonomyServiceTrait>,
    ) -> Self {
        Self {
            activity_service,
            account_repo,
            alternative_assets,
            assignments,
            taxonomy_service,
        }
    }

    /// Card withdrawals of the last `days` not converted yet, newest first.
    pub fn candidates(&self, days: i64, timezone: &str) -> Result<Vec<Candidate>> {
        let since = Utc::now() - chrono::Duration::days(days.clamp(1, 366));
        let cards = self
            .account_repo
            .list(None, Some(false), None)
            .map_err(anyhow::Error::from)?
            .into_iter()
            .filter(|a| a.account_type == account_types::CREDIT_CARD)
            .collect::<Vec<_>>();
        let mut out = Vec::new();
        for card in &cards {
            let activities = self
                .activity_service
                .get_activities_by_account_id(&card.id)
                .map_err(anyhow::Error::from)?;
            let converted: Vec<String> = activities
                .iter()
                .filter_map(|a| {
                    msi_meta(a)?
                        .get("chargeActivityId")?
                        .as_str()
                        .map(String::from)
                })
                .collect();
            for a in activities {
                if a.activity_date < since
                    || a.effective_type() != "WITHDRAWAL"
                    || !a.is_posted()
                    || converted.contains(&a.id)
                    || msi_meta(&a).is_some()
                {
                    continue;
                }
                let Some(amount) = a.amount.map(|d| d.abs()).and_then(|d| d.to_f64()) else {
                    continue;
                };
                out.push(Candidate {
                    activity_id: a.id.clone(),
                    account_id: card.id.clone(),
                    account_name: card.name.clone(),
                    date: activity_date_in_user_timezone(a.activity_date, timezone),
                    amount,
                    currency: a.currency.clone(),
                    notes: charge_text(a.description.as_deref(), a.notes.as_deref()),
                });
            }
        }
        out.sort_by_key(|c| std::cmp::Reverse(c.date));
        Ok(out)
    }

    /// Turn a posted card charge into a zero-rate loan plus a card credit.
    pub async fn convert(&self, input: ConvertInput, timezone: &str) -> Result<ConvertResult> {
        if !(1..=60).contains(&input.months) {
            return Err(refuse!("months must be between 1 and 60"));
        }
        let charge = self
            .activity_service
            .get_activity(&input.activity_id)
            .map_err(anyhow::Error::from)?;
        let card = self
            .account_repo
            .get_by_id(&charge.account_id)
            .map_err(anyhow::Error::from)?;
        if card.account_type != account_types::CREDIT_CARD {
            return Err(refuse!("only credit card charges can be converted to MSI"));
        }
        if charge.effective_type() != "WITHDRAWAL" || !charge.is_posted() {
            return Err(refuse!("only a posted card charge can be converted to MSI"));
        }
        if msi_meta(&charge).is_some() {
            return Err(refuse!("this activity is already MSI bookkeeping"));
        }
        // The loan and its card credit are written one after the other, so a
        // repeated request must not start a second pair for the same charge.
        let already_converted = self
            .activity_service
            .get_activities_by_account_id(&card.id)
            .map_err(anyhow::Error::from)?
            .iter()
            .any(|a| {
                msi_meta(a)
                    .and_then(|m| {
                        m.get("chargeActivityId")?
                            .as_str()
                            .map(|id| id == charge.id)
                    })
                    .unwrap_or(false)
            });
        if already_converted {
            return Err(refuse!("this charge is already converted to MSI"));
        }
        // Fail before anything is written when the category is not set up.
        self.msi_category_id()?;
        let amount = charge
            .amount
            .map(|d| d.abs())
            .filter(|d| *d > Decimal::ZERO)
            .ok_or_else(|| refuse!("charge has no amount"))?;
        let charge_date = activity_date_in_user_timezone(charge.activity_date, timezone);
        if input.first_due <= charge_date {
            return Err(refuse!("first due date must be after the charge"));
        }
        let name = input
            .name
            .filter(|n| !n.trim().is_empty())
            .or_else(|| charge_text(charge.description.as_deref(), charge.notes.as_deref()))
            .unwrap_or_else(|| format!("MSI {}", charge_date));
        let loan = msi_loan_setup(
            amount,
            charge_date,
            input.months,
            input.first_due,
            input.monthly,
        )?;

        // A loan written for this charge whose card credit never landed (the
        // second write failed): finish that pair instead of starting another,
        // or both loans would post instalments.
        let unfinished = self
            .alternative_assets
            .get_alternative_holdings()
            .map_err(anyhow::Error::from)?
            .into_iter()
            .find(|h| h.kind == AssetKind::Liability && loan_charge_id(h) == Some(&charge.id))
            .map(|h| h.id);
        let loan_id = match unfinished {
            Some(id) => id,
            None => {
                self.alternative_assets
                    .create_alternative_asset(CreateAlternativeAssetRequest {
                        kind: AssetKind::Liability,
                        name: format!("MSI {name} ({})", card.name),
                        currency: charge.currency.clone(),
                        current_value: amount,
                        value_date: charge_date,
                        purchase_price: None,
                        purchase_date: None,
                        metadata: Some(json!({
                            "sub_type": "credit_card",
                            MSI_KEY: {
                                "cardAccountId": card.id,
                                "chargeActivityId": charge.id,
                                "months": input.months,
                            }
                        })),
                        linked_asset_id: None,
                        loan: Some(loan),
                    })
                    .await
                    .map_err(anyhow::Error::from)?
                    .asset_id
            }
        };

        let financing = self
            .create_card_activity(
                &card.id,
                "CREDIT",
                charge.activity_date,
                amount,
                &charge.currency,
                format!("MSI financed: {name}"),
                json!({ MSI_KEY: {
                    "loanId": loan_id,
                    "role": "financing",
                    "chargeActivityId": charge.id,
                }}),
                format!("msi:{loan_id}:financing"),
            )
            .await?;
        Ok(ConvertResult {
            loan_id,
            financing_activity_id: financing.id,
        })
    }

    /// Post every MSI instalment due on or before `as_of` that has no payment
    /// yet, as a card withdrawal tagged as that instalment. Idempotent.
    pub async fn post_due(
        &self,
        as_of: NaiveDate,
        timezone: &str,
    ) -> Result<Vec<PostedInstalment>> {
        let mut posted = Vec::new();
        let holdings = self
            .alternative_assets
            .get_alternative_holdings()
            .map_err(anyhow::Error::from)?;
        for holding in holdings.iter().filter(|h| h.kind == AssetKind::Liability) {
            // One loan that cannot post (a voided instalment, an archived card,
            // a bad `postFrom`) must not hold back the loans after it.
            if let Err(e) = self.post_loan(holding, as_of, timezone, &mut posted).await {
                log::warn!("MSI: loan {} not posted: {e}", holding.id);
            }
        }
        Ok(posted)
    }

    async fn post_loan(
        &self,
        holding: &AlternativeHolding,
        as_of: NaiveDate,
        timezone: &str,
        posted: &mut Vec<PostedInstalment>,
    ) -> Result<()> {
        // Converted charges carry a nested `msi` object; loans opted in later
        // through the metadata route (flat strings only) use `msi_*` keys.
        let meta_str = |nested: &str, flat: &str| -> Option<String> {
            let m = holding.metadata.as_ref()?;
            m.get(MSI_KEY)
                .and_then(|v| v.get(nested)?.as_str())
                .or_else(|| m.get(flat)?.as_str())
                .map(String::from)
        };
        let Some(card_id) = meta_str("cardAccountId", "msi_card_account_id") else {
            return Ok(());
        };
        // Loans that existed before auto-posting carry `postFrom`: instalments
        // before that day were settled some other way and must not be posted.
        let post_from = post_from(holding.metadata.as_ref())?;
        let instalments = self
            .alternative_assets
            .get_loan_instalments(&holding.id, as_of)
            .map_err(anyhow::Error::from)?;
        let total = holding
            .metadata
            .as_ref()
            .and_then(|m| m.get(MSI_KEY)?.get("months")?.as_u64())
            .or_else(|| {
                holding
                    .loan
                    .as_ref()
                    .and_then(|l| l.original_amount.zip(l.payment_amount))
                    .map(|(o, p)| (o / p).round() as u64)
            })
            .unwrap_or(instalments.len() as u64) as usize;
        let paid: Vec<NaiveDate> = self
            .alternative_assets
            .get_loan_payments(&holding.id)
            .map_err(anyhow::Error::from)?
            .into_iter()
            .filter_map(|p| match p.applies_to {
                Some(PaymentTarget::Instalment(d)) => Some(d),
                _ => None,
            })
            .collect();
        // Instalments already posted to the card. A withdrawal whose loan
        // link failed is found here and linked, not posted a second time.
        let posted_already: HashMap<String, String> = self
            .activity_service
            .get_activities_by_account_id(&card_id)
            .map_err(anyhow::Error::from)?
            .iter()
            .filter_map(|a| {
                let m = msi_meta(a)?;
                if m.get("loanId")?.as_str()? != holding.id {
                    return None;
                }
                Some((m.get("due")?.as_str()?.to_string(), a.id.clone()))
            })
            .collect();
        for (index, instalment) in instalments.iter().enumerate() {
            if instalment.due_date > as_of
                || post_from.is_some_and(|from| instalment.due_date < from)
                || instalment.status == InstalmentStatus::Paid
                || paid.contains(&instalment.due_date)
                || instalment.scheduled <= 0.0
            {
                continue;
            }
            let amount = Decimal::try_from(instalment.scheduled)
                .map_err(anyhow::Error::from)?
                .round_dp(2);
            let when = local_noon_utc(instalment.due_date, timezone);
            let activity_id = match posted_already.get(&instalment.due_date.to_string()) {
                Some(id) => id.clone(),
                None => {
                    self.create_card_activity(
                        &card_id,
                        "WITHDRAWAL",
                        when,
                        amount,
                        &holding.currency,
                        format!("MSI {}/{} {}", index + 1, total, holding.name),
                        json!({ MSI_KEY: {
                            "loanId": holding.id,
                            "role": "instalment",
                            "due": instalment.due_date,
                        }}),
                        format!("msi:{}:instalment:{}", holding.id, instalment.due_date),
                    )
                    .await?
                    .id
                }
            };
            self.alternative_assets
                .link_loan_payment(
                    &activity_id,
                    PaymentLink::Link {
                        loan_id: holding.id.clone(),
                        escrow: None,
                        applies_to: Some(PaymentTarget::Instalment(instalment.due_date)),
                        replace_event: false,
                    },
                )
                .await
                .map_err(anyhow::Error::from)?;
            posted.push(PostedInstalment {
                loan_id: holding.id.clone(),
                loan_name: holding.name.clone(),
                due_date: instalment.due_date,
                amount: amount.to_f64().unwrap_or(0.0),
                activity_id,
            });
        }
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    async fn create_card_activity(
        &self,
        account_id: &str,
        activity_type: &str,
        when: DateTime<Utc>,
        amount: Decimal,
        currency: &str,
        notes: String,
        metadata: Value,
        // Names the loan and the instalment, not the content: two same-day,
        // same-amount charges converted alike would share a content key.
        idempotency_key: String,
    ) -> Result<Activity> {
        // Before the write: an activity left without its category would count as spending.
        let category = self.msi_category_id()?;
        let activity = self
            .activity_service
            .create_activity(NewActivity {
                id: None,
                account_id: account_id.to_string(),
                asset: None,
                activity_type: activity_type.to_string(),
                subtype: None,
                activity_date: when.to_rfc3339(),
                quantity: None,
                unit_price: None,
                currency: currency.to_string(),
                fee: None,
                tax: None,
                amount: Some(amount),
                status: None,
                notes: Some(notes),
                description: None,
                payee: None,
                fx_rate: None,
                metadata: Some(metadata.to_string()),
                needs_review: None,
                source_system: None,
                source_record_id: None,
                source_group_id: None,
                idempotency_key: Some(idempotency_key),
                import_run_id: None,
            })
            .await
            .map_err(anyhow::Error::from)?;
        self.assignments
            .assign_single(&activity.id, SPENDING_TAXONOMY, &category)
            .await?;
        Ok(activity)
    }

    fn msi_category_id(&self) -> Result<String> {
        let taxonomy = self
            .taxonomy_service
            .get_taxonomy(SPENDING_TAXONOMY)?
            .ok_or_else(|| anyhow!("spending categories taxonomy is missing"))?;
        taxonomy
            .categories
            .iter()
            .find(|c| c.name.eq_ignore_ascii_case(MSI_CATEGORY_NAME))
            .map(|c| c.id.clone())
            .ok_or_else(|| {
                refuse!("create a spending category named \"{MSI_CATEGORY_NAME}\" and exclude it from spending first")
            })
    }
}

fn msi_meta(activity: &Activity) -> Option<Value> {
    activity.metadata.as_ref()?.get(MSI_KEY).cloned()
}

/// The charge an MSI loan was converted from.
fn loan_charge_id(holding: &AlternativeHolding) -> Option<&String> {
    match holding
        .metadata
        .as_ref()?
        .get(MSI_KEY)?
        .get("chargeActivityId")?
    {
        Value::String(id) => Some(id),
        _ => None,
    }
}

/// The day a loan's instalments start posting, when it has one. A value that
/// is there but is not a date is an error: read as "no lower bound", it would
/// post every past instalment of a loan that asked for a bound.
fn post_from(metadata: Option<&Value>) -> Result<Option<NaiveDate>> {
    let raw = metadata.and_then(|m| {
        m.get(MSI_KEY)
            .and_then(|v| v.get("postFrom"))
            .or_else(|| m.get("msi_post_from"))
    });
    match raw {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(d)) if d.trim().is_empty() => Ok(None),
        Some(v) => v
            .as_str()
            .and_then(|d| NaiveDate::parse_from_str(d.trim(), "%Y-%m-%d").ok())
            .map(Some)
            .ok_or_else(|| anyhow!("postFrom is not a YYYY-MM-DD date")),
    }
}

/// Noon in the user's zone on `date`, so the activity shows on that day everywhere.
fn local_noon_utc(date: NaiveDate, timezone: &str) -> DateTime<Utc> {
    let tz: chrono_tz::Tz = timezone.parse().unwrap_or(chrono_tz::UTC);
    let naive = date.and_hms_opt(12, 0, 0).unwrap_or_default();
    tz.from_local_datetime(&naive)
        .single()
        .map(|dt| dt.with_timezone(&Utc))
        .unwrap_or_else(|| Utc.from_utc_datetime(&naive))
}

/// The zero-rate loan for an MSI plan. A typed instalment must settle the
/// charge in exactly `months`: the last one is the only one that takes less.
fn msi_loan_setup(
    amount: Decimal,
    charge_date: NaiveDate,
    months: u32,
    first_due: NaiveDate,
    monthly: Option<f64>,
) -> Result<LoanSetup> {
    let payment = monthly
        .map(|m| {
            let m = Decimal::try_from(m)
                .map_err(|_| refuse!("monthly instalment is not a number"))?
                .round_dp(2);
            let n = Decimal::from(months);
            if m <= Decimal::ZERO || m * (n - Decimal::ONE) >= amount || m * n < amount {
                return Err(refuse!(
                    "monthly instalment must settle the charge in exactly {months} months"
                ));
            }
            Ok(m.to_f64().unwrap_or(0.0))
        })
        .transpose()?;
    Ok(LoanSetup {
        original_amount: amount.to_f64(),
        origination_date: Some(charge_date),
        interest_rate: Some(0.0),
        schedule: Some(LoanSchedule {
            frequency: LoanFrequency::Monthly,
            interest_method: InterestMethod::default(),
            first_payment_date: Some(first_due),
            amortization_months: Some(months),
            last_payment_date: None,
            payment_amount: payment,
            renewal_maturity: None,
            payment_account_id: None,
            escrow_amount: None,
        }),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Datelike;

    #[test]
    fn a_charge_is_called_by_its_description_then_its_note() {
        let text = charge_text;
        assert_eq!(text(Some("Vuelo"), Some("nota")).as_deref(), Some("Vuelo"));
        assert_eq!(text(Some("  "), Some("Laptop")).as_deref(), Some("Laptop"));
        assert_eq!(text(None, Some("Laptop")).as_deref(), Some("Laptop"));
        assert_eq!(text(None, Some(" ")), None);
    }

    #[test]
    fn noon_lands_on_the_same_local_day() {
        let d = NaiveDate::from_ymd_opt(2026, 12, 5).unwrap();
        let utc = local_noon_utc(d, "America/Mexico_City");
        assert_eq!(utc.day(), 5);
        assert_eq!(
            activity_date_in_user_timezone(utc, "America/Mexico_City"),
            d
        );
    }

    fn day(s: &str) -> NaiveDate {
        s.parse().unwrap()
    }

    #[test]
    fn a_post_from_that_is_not_a_date_is_an_error_not_no_bound() {
        let from = Some(day("2026-12-01"));
        assert_eq!(post_from(None).unwrap(), None);
        assert_eq!(post_from(Some(&json!({}))).unwrap(), None);
        assert_eq!(
            post_from(Some(&json!({ "msi_post_from": " " }))).unwrap(),
            None
        );
        assert_eq!(
            post_from(Some(&json!({ "msi_post_from": "2026-12-01" }))).unwrap(),
            from
        );
        assert_eq!(
            post_from(Some(&json!({ "msi": { "postFrom": "2026-12-01" } }))).unwrap(),
            from
        );
        assert!(post_from(Some(&json!({ "msi_post_from": "01/12/2026" }))).is_err());
        assert!(post_from(Some(&json!({ "msi": { "postFrom": 20261201 } }))).is_err());
    }

    fn instalments(monthly: Option<f64>) -> Vec<f64> {
        use wealthfolio_core::assets::loan::{
            apply_loan_setup, calculate_loan, LoanCalculationRequest,
        };
        let setup = msi_loan_setup(
            Decimal::from(1_000),
            day("2026-01-10"),
            3,
            day("2026-02-10"),
            monthly,
        )
        .unwrap();
        let metadata = apply_loan_setup(&json!({}), &setup).unwrap();
        calculate_loan(&LoanCalculationRequest {
            metadata,
            balances: Vec::new(),
            as_of: day("2026-01-10"),
            payments: Vec::new(),
        })
        .unwrap()
        .rows
        .iter()
        .filter(|r| r.scheduled_payment)
        .map(|r| r.payment)
        .collect()
    }

    #[test]
    fn a_typed_instalment_leaves_the_remainder_to_the_last_month() {
        assert_eq!(instalments(Some(334.0)), vec![334.0, 334.0, 332.0]);
    }

    #[test]
    fn without_an_instalment_the_engine_solves_one() {
        assert_eq!(instalments(None), vec![333.34, 333.34, 333.32]);
    }

    #[test]
    fn an_instalment_that_does_not_settle_in_the_months_is_refused() {
        let setup = |m: f64| {
            msi_loan_setup(
                Decimal::from(1_000),
                day("2026-01-10"),
                3,
                day("2026-02-10"),
                Some(m),
            )
        };
        assert!(setup(333.0).is_err()); // leaves a balance after 3 months
        assert!(setup(500.0).is_err()); // settles in 2 months
        assert!(setup(0.0).is_err());
        assert!(setup(333.34).is_ok());
        assert!(setup(499.99).is_ok());
    }
}
