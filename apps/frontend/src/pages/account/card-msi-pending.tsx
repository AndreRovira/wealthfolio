import { useTranslation } from "react-i18next";

import { useAlternativeHoldings } from "@/hooks/use-alternative-assets";
import { useValuationHistory } from "@/hooks/use-valuation-history";
import { msiPending } from "@/features/spending/lib/msi";
import type { Account, DateRange } from "@/lib/types";
import { PrivacyAmount } from "@wealthfolio/ui";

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
