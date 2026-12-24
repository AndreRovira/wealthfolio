import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { GainAmount, Skeleton } from "@wealthfolio/ui";

import { DashboardCard } from "@/components/dashboard-card";
import { HoldingPerformancePercent } from "@/components/holding-performance-percent";
import { useHoldings } from "@/hooks/use-holdings";
import { HoldingType, isAlternativeAssetKind } from "@/lib/constants";
import { presentHoldingPerformance } from "@/lib/holding-performance";
import type { AccountScope, Holding } from "@/lib/types";

const ALL_ACCOUNTS: AccountScope = { type: "all" };

/** Investment holdings whose total return is a loss, the largest loss first. */
export function losingPositions(holdings: Holding[]) {
  return holdings
    .filter(
      (h) =>
        h.holdingType !== HoldingType.CASH && !(h.assetKind && isAlternativeAssetKind(h.assetKind)),
    )
    .map((holding) => ({ holding, ...presentHoldingPerformance(holding, "return", "base") }))
    .filter((row) => (row.amount ?? 0) < 0)
    .sort((a, b) => (a.amount ?? 0) - (b.amount ?? 0));
}

/** Dashboard tile: the positions that are losing money, worst first. */
export function LosingPositionsCard() {
  const { t } = useTranslation();
  const { holdings, isLoading } = useHoldings(ALL_ACCOUNTS);
  const rows = losingPositions(holdings);
  const baseCurrency = holdings[0]?.baseCurrency ?? "";

  return (
    <DashboardCard title={t("dashboard:losing_positions.title")}>
      {isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : rows.length === 0 ? (
        <p className="text-muted-foreground text-xs">{t("dashboard:losing_positions.none")}</p>
      ) : (
        <div className="space-y-1.5">
          {rows.map(({ holding, amount, percent }) => (
            <Link
              key={holding.id}
              to={`/holdings/${encodeURIComponent(holding.instrument?.id ?? holding.id)}`}
              className="flex items-center gap-2 text-xs hover:underline"
            >
              <span dir="auto" className="text-foreground min-w-0 flex-1 truncate">
                {holding.instrument?.symbol ?? holding.id}
              </span>
              <GainAmount
                value={amount ?? 0}
                currency={baseCurrency}
                displayCurrency={false}
                className="text-xs"
              />
              <HoldingPerformancePercent value={percent} className="w-14 text-end text-xs" />
            </Link>
          ))}
        </div>
      )}
    </DashboardCard>
  );
}
