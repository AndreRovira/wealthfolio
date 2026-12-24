import { useTranslation } from "react-i18next";

import { useAlternativeHoldings } from "@/hooks/use-alternative-assets";
import { useValuationHistory } from "@/hooks/use-valuation-history";
import type { Account, AlternativeAssetHolding, DateRange } from "@/lib/types";
import { PrivacyAmount } from "@wealthfolio/ui";

/** The card an MSI loan bills to: nested for converted charges, flat for loans opted in later. */
export function msiCardId(holding: AlternativeAssetHolding): string | undefined {
  const meta = holding.metadata;
  const nested = (meta?.msi as { cardAccountId?: unknown } | undefined)?.cardAccountId;
  const id = nested ?? meta?.msi_card_account_id;
  return typeof id === "string" ? id : undefined;
}

/** What MSI loans still owe: all of them, or those billed to one card. */
export function msiPending(holdings: AlternativeAssetHolding[], cardId?: string): number {
  return holdings
    .filter((h) => {
      const card = h.kind === "liability" ? msiCardId(h) : undefined;
      return card !== undefined && (cardId === undefined || card === cardId);
    })
    .reduce((sum, h) => sum + Math.max(0, Number(h.marketValue)), 0);
}

/**
 * MSI not billed yet lives in its loans, not in the card; shown under the
 * balance owed so the card reads like the bank's total, net worth untouched.
 */
export function CardMsiPending({
  account,
  dateRange,
}: {
  account: Account;
  dateRange: DateRange | undefined;
}) {
  const { t } = useTranslation();
  const { data: holdings } = useAlternativeHoldings();
  // Same query as the overview above it, so this reads its cache.
  const { valuationHistory } = useValuationHistory(
    dateRange,
    { type: "account", accountId: account.id },
    { includeLiabilities: true },
  );
  const pending = msiPending(holdings ?? [], account.id);
  const last = valuationHistory?.at(-1);
  if (pending <= 0 || !last) return null;
  // Balances owed are negative.
  const owed = -Number(last.totalValue) || 0;

  return (
    <div className="text-muted-foreground mt-2 flex flex-wrap gap-x-4 px-1 text-xs">
      <span>
        {t("account:msi_pending")} <PrivacyAmount value={pending} currency={account.currency} />
      </span>
      <span>
        {t("account:total_with_msi")}{" "}
        <span className="text-foreground font-semibold">
          <PrivacyAmount value={owed + pending} currency={account.currency} />
        </span>
      </span>
    </div>
  );
}
