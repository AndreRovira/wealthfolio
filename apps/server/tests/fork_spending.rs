#![allow(clippy::unwrap_used, clippy::panic, reason = "test code")]
//! Fork: envelopes and MSI against the real services on an empty database.
//! One test, as the state is built from process-wide environment variables.

use chrono::{Duration, NaiveDate, Utc};
use serde_json::json;
use tempfile::tempdir;
use wealthfolio_core::accounts::{Account, AccountServiceTrait};
use wealthfolio_core::activities::Activity;
use wealthfolio_core::assets::AssetKind;
use wealthfolio_core::settings::SettingsServiceTrait;
use wealthfolio_core::taxonomies::NewCategory;
use wealthfolio_core::utils::time_utils::activity_date_in_user_timezone;
use wealthfolio_server::{build_state, config::Config, AppState};
use wealthfolio_spending::envelopes::{
    ActivityEnvelope, ActivityEnvelopeInput, EnvelopeCategoryLink,
};
use wealthfolio_spending::error::SpendingError;
use wealthfolio_spending::msi::ConvertInput;
use wealthfolio_spending::settings::SpendingSettingsUpdate;

const TZ: &str = "America/Mexico_City";
const SPENDING: &str = "spending_categories";

struct Fixture {
    state: std::sync::Arc<AppState>,
    currency: String,
}

impl Fixture {
    async fn account(&self, name: &str, account_type: &str) -> Account {
        self.state
            .account_service
            .create_account(
                serde_json::from_value(json!({
                    "name": name,
                    "accountType": account_type,
                    "currency": self.currency,
                    "isDefault": false,
                    "isActive": true,
                }))
                .unwrap(),
            )
            .await
            .unwrap()
    }

    async fn withdrawal(&self, account: &Account, days_ago: i64, amount: i64) -> Activity {
        self.state
            .activity_service
            .create_activity(
                serde_json::from_value(json!({
                    "accountId": account.id,
                    "activityType": "WITHDRAWAL",
                    "activityDate": (Utc::now() - Duration::days(days_ago)).to_rfc3339(),
                    "amount": amount,
                    "currency": self.currency,
                    "notes": format!("charge {amount}"),
                }))
                .unwrap(),
            )
            .await
            .unwrap()
    }

    async fn envelope(&self, name: &str) -> String {
        self.state
            .envelope_service
            .create_envelope(
                serde_json::from_value(json!({ "name": name, "startDate": "2020-01-01" })).unwrap(),
            )
            .await
            .unwrap()
            .id
    }

    async fn pin(&self, activity_id: &str, envelope_id: &str) {
        self.state
            .envelope_service
            .set_activity_envelope(
                activity_id,
                ActivityEnvelopeInput {
                    envelope: Some(ActivityEnvelope {
                        envelope_id: Some(envelope_id.to_string()),
                        bill_id: None,
                    }),
                },
            )
            .await
            .unwrap();
    }

    async fn balance(&self, envelope_id: &str) -> f64 {
        self.state
            .envelope_service
            .snapshot(None, &self.currency, TZ)
            .await
            .unwrap()
            .envelopes
            .into_iter()
            .find(|row| row.envelope.id == envelope_id)
            .unwrap()
            .balance
    }

    fn msi_loans(&self) -> Vec<String> {
        self.state
            .alternative_asset_service
            .get_alternative_holdings()
            .unwrap()
            .into_iter()
            .filter(|h| {
                h.kind == AssetKind::Liability
                    && h.metadata.as_ref().is_some_and(|m| m.get("msi").is_some())
            })
            .map(|h| h.id)
            .collect()
    }
}

fn refused<T: std::fmt::Debug>(result: anyhow::Result<T>) -> bool {
    matches!(
        result.unwrap_err().downcast_ref::<SpendingError>(),
        Some(SpendingError::Refused { .. })
    )
}

#[tokio::test]
async fn envelopes_and_msi_keep_their_books_straight() {
    let tmp = tempdir().unwrap();
    std::env::set_var("WF_DATA_DIR", "");
    std::env::set_var("WF_DB_PATH", tmp.path().join("test.db"));
    std::env::set_var("WF_SECRET_KEY", "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!");
    std::env::set_var("WF_LISTEN_ADDR", "127.0.0.1:0");
    let config = Config::from_env().unwrap();
    let state = build_state(&config).await.unwrap();
    // Everything in the base currency, so nothing here needs an exchange rate.
    let currency = "MXN".to_string();
    state
        .settings_service
        .update_settings(
            &serde_json::from_value(json!({ "baseCurrency": currency, "timezone": TZ })).unwrap(),
        )
        .await
        .unwrap();
    let f = Fixture { state, currency };
    let today = activity_date_in_user_timezone(Utc::now(), TZ);

    let cash = f.account("Checking", "CASH").await;
    let card = f.account("Visa", "CREDIT_CARD").await;
    f.state
        .spending_settings_service
        .update(SpendingSettingsUpdate {
            enabled: Some(true),
            account_ids: Some(vec![cash.id.clone(), card.id.clone()]),
            excluded_category_ids: None,
        })
        .await
        .unwrap();

    // --- An archived account keeps what it spent in its pot.
    let food = f.envelope("Food").await;
    let lunch = f.withdrawal(&cash, 3, 100).await;
    f.state
        .envelope_service
        .set_activity_envelope(
            &lunch.id,
            ActivityEnvelopeInput {
                envelope: Some(ActivityEnvelope {
                    envelope_id: Some(food.clone()),
                    bill_id: None,
                }),
            },
        )
        .await
        .unwrap();
    assert_eq!(f.balance(&food).await, -100.0);
    f.state
        .account_service
        .update_account(
            serde_json::from_value(json!({
                "id": cash.id,
                "name": cash.name,
                "accountType": cash.account_type,
                "isDefault": false,
                "isActive": true,
                "isArchived": true,
            }))
            .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(f.balance(&food).await, -100.0);

    // --- Money cannot be written to a bill of another envelope.
    let rent = f.envelope("Rent").await;
    let bill = f
        .state
        .envelope_service
        .create_bill(
            serde_json::from_value(json!({ "envelopeId": rent, "name": "Landlord" })).unwrap(),
        )
        .await
        .unwrap();
    let stray = serde_json::from_value(json!({
        "envelopeId": food,
        "billId": bill.id,
        "entryDate": today,
        "amount": 50.0,
        "kind": "adjustment",
    }))
    .unwrap();
    assert!(refused(f.state.envelope_service.add_entry(stray).await));

    // --- Archiving an envelope unlinks its categories, as deleting does.
    let trips = f.envelope("Trips").await;
    f.state
        .envelope_service
        .replace_links(
            &trips,
            vec![EnvelopeCategoryLink {
                category_id: "cat_food".into(),
                envelope_id: trips.clone(),
                bill_id: None,
            }],
            &f.currency,
            TZ,
        )
        .await
        .unwrap();
    f.state
        .envelope_service
        .update_envelope(
            &trips,
            serde_json::from_value(json!({ "name": "Trips", "archived": true })).unwrap(),
            &f.currency,
            TZ,
        )
        .await
        .unwrap();
    let links = f.state.envelope_service.list_links().await.unwrap();
    assert!(links.iter().all(|link| link.envelope_id != trips));

    // --- MSI: a conversion whose card credit never landed is finished, not doubled.
    f.state
        .taxonomy_service
        .create_category(NewCategory {
            taxonomy_id: SPENDING.into(),
            name: "MSI payments".into(),
            key: "msi_payments".into(),
            ..Default::default()
        })
        .await
        .unwrap();
    let charge = f.withdrawal(&card, 70, 1200).await;
    let first_due: NaiveDate = today - Duration::days(40);
    let convert = || ConvertInput {
        activity_id: charge.id.clone(),
        months: 3,
        first_due,
        name: None,
        monthly: None,
    };
    let converted = f.state.msi_service.convert(convert(), TZ).await.unwrap();
    assert_eq!(f.msi_loans(), vec![converted.loan_id.clone()]);
    assert!(refused(f.state.msi_service.convert(convert(), TZ).await));
    // The loan without its credit: what a failed second write leaves behind.
    f.state
        .activity_service
        .delete_activity(converted.financing_activity_id.clone())
        .await
        .unwrap();
    let finished = f.state.msi_service.convert(convert(), TZ).await.unwrap();
    assert_eq!(finished.loan_id, converted.loan_id);
    assert_eq!(f.msi_loans(), vec![converted.loan_id.clone()]);

    // --- MSI: instalments due post once, and never ahead of their day.
    let posted = f.state.msi_service.post_due(today, TZ).await.unwrap();
    assert_eq!(
        posted.len(),
        2,
        "due 40 and ~10 days ago; the third is ahead"
    );
    assert!(posted
        .iter()
        .all(|p| p.loan_id == converted.loan_id && p.amount == 400.0));
    assert!(f
        .state
        .msi_service
        .post_due(today, TZ)
        .await
        .unwrap()
        .is_empty());

    // --- An envelope's history: its ledger entries and the activities that
    // moved it add up to its balance, a card credit coming back in.
    let rewards = f.envelope("Rewards").await;
    f.state
        .envelope_service
        .add_entry(
            serde_json::from_value(json!({
                "envelopeId": rewards,
                "entryDate": today,
                "amount": 500.0,
                "kind": "adjustment",
            }))
            .unwrap(),
        )
        .await
        .unwrap();
    let bought = f.withdrawal(&card, 2, 300).await;
    let cashback = f
        .state
        .activity_service
        .create_activity(
            serde_json::from_value(json!({
                "accountId": card.id,
                "activityType": "CREDIT",
                "activityDate": (Utc::now() - Duration::days(1)).to_rfc3339(),
                "amount": 120,
                "currency": f.currency,
                "description": "Cashback",
            }))
            .unwrap(),
        )
        .await
        .unwrap();
    f.pin(&bought.id, &rewards).await;
    f.pin(&cashback.id, &rewards).await;
    let mut flows = f
        .state
        .envelope_service
        .list_flows(&rewards, &f.currency, TZ)
        .await
        .unwrap();
    flows.sort_by(|a, b| a.amount.total_cmp(&b.amount));
    let moved: Vec<(&str, f64, Option<&str>)> = flows
        .iter()
        .map(|flow| {
            (
                flow.activity_id.as_str(),
                flow.amount,
                flow.description.as_deref(),
            )
        })
        .collect();
    assert_eq!(
        moved,
        vec![
            (bought.id.as_str(), -300.0, None),
            (cashback.id.as_str(), 120.0, Some("Cashback")),
        ]
    );
    assert_eq!(f.balance(&rewards).await, 500.0 - 300.0 + 120.0);

    for key in ["WF_DB_PATH", "WF_SECRET_KEY", "WF_LISTEN_ADDR"] {
        std::env::remove_var(key);
    }
}
