import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";

import { Icons, PrivacyAmount, Skeleton } from "@wealthfolio/ui";

import { DashboardCard } from "@/components/dashboard-card";
import { cn } from "@/lib/utils";

import { getIncomePlan, PLAN_KEY } from "../adapters/income-plan";
import { useFxPending } from "./fx-pending-card";
import { LoadFailed } from "./load-failed";
import { useReconcile } from "../hooks/use-reconcile";

/** Dashboard tile: is every peso accounted for, and what is free to spend. */
export function ReconcileCard() {
  const { t } = useTranslation();
  const { data, isError, refetch } = useReconcile();
  const plan = useQuery({ queryKey: [PLAN_KEY], queryFn: getIncomePlan });
  const tolerance = plan.data?.reconcile?.tolerance ?? 1;
  const pending = useFxPending().data?.length ?? 0;
  const manage = (
    <Link
      to="/spending/budget?tab=reconcile"
      className="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline"
    >
      {t("spending:budgetChart.manage")}
    </Link>
  );
  if (!data) {
    return (
      <DashboardCard title={t("spending:reconcile.title")} action={manage}>
        {isError ? <LoadFailed onRetry={refetch} /> : <Skeleton className="h-16 w-full" />}
      </DashboardCard>
    );
  }
  const ok = Math.abs(data.difference) <= tolerance;
  return (
    <DashboardCard title={t("spending:reconcile.title")} action={manage}>
      {pending > 0 && (
        <Link
          to="/spending/budget?tab=reconcile"
          className="text-warning mb-2 flex items-center gap-1 text-xs hover:underline"
        >
          <Icons.AlertCircle className="h-3.5 w-3.5" />
          {t("spending:fxPending.count", { count: pending })}
        </Link>
      )}
      <div className="grid gap-3 text-xs sm:grid-cols-2">
        <div>
          <div className="text-muted-foreground text-2xs tracking-wide uppercase">
            {t("spending:reconcile.difference")}
          </div>
          <div
            className={cn(
              "flex items-center gap-1 text-sm font-semibold tabular-nums",
              ok ? "text-success" : "text-destructive",
            )}
          >
            {ok ? (
              <Icons.Check className="h-3.5 w-3.5" />
            ) : (
              <Icons.AlertTriangle className="h-3.5 w-3.5" />
            )}
            <PrivacyAmount value={data.difference} currency={data.currency} />
          </div>
        </div>
        <div>
          <div className="text-muted-foreground text-2xs tracking-wide uppercase">
            {t("spending:reconcile.float")}
          </div>
          <div className="text-sm font-semibold tabular-nums">
            <PrivacyAmount value={data.float} currency={data.currency} />
          </div>
        </div>
      </div>
    </DashboardCard>
  );
}
