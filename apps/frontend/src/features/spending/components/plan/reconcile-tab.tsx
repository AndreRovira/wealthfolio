import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button, Input, PrivacyAmount, ResponsiveSelect, Skeleton } from "@wealthfolio/ui";
import { cn } from "@/lib/utils";
import { saveIncomePlan, type IncomePlanDocument, PLAN_KEY } from "../../adapters/income-plan";
import { FxPendingCard } from "../fx-pending-card";
import { useEnvelopeSnapshot } from "../../hooks/use-envelopes";
import { useReconcile, type Reconcile } from "../../hooks/use-reconcile";
import { CARD, NO_ENVELOPE } from "./shared";

// ----------------------------- reconcile -----------------------------

export function ReconcileTab({
  plan,
  external,
}: {
  plan: IncomePlanDocument;
  external: Record<string, number>;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data, isLoading } = useReconcile();
  const envelopes = useEnvelopeSnapshot().data?.envelopes ?? [];
  const [tolerance, setTolerance] = useState(String(plan.reconcile?.tolerance ?? 1));
  const saveReconcile = useMutation({
    mutationFn: (patch: Partial<NonNullable<IncomePlanDocument["reconcile"]>>) =>
      saveIncomePlan(
        { ...plan, reconcile: { tolerance: 1, ...plan.reconcile, ...patch } },
        external,
      ),
    onSuccess: () => void qc.invalidateQueries({ queryKey: [PLAN_KEY] }),
    onError: () => toast.error(t("spending:plan.saveFailed")),
  });
  if (!data) return isLoading ? <Skeleton className="h-40 w-full" /> : null;
  const tol = Number(tolerance) || 0;
  const ok = Math.abs(data.difference) <= tol;
  const line = (
    label: string,
    v: number,
    opts?: { strong?: boolean; minus?: boolean; cls?: string },
  ) => (
    <div className="flex items-center justify-between text-xs">
      <span className={opts?.strong ? "text-foreground font-medium" : "text-muted-foreground"}>
        {label}
      </span>
      <span className={cn("tabular-nums", opts?.strong && "font-semibold", opts?.cls)}>
        {opts?.minus ? "− " : ""}
        <PrivacyAmount value={v} currency={data.currency} />
      </span>
    </div>
  );
  const rows = (list: Reconcile["cash"]) =>
    list.map((r) => (
      <div
        key={r.account.id}
        className={cn(
          "flex items-center justify-between text-xs",
          r.excluded && "text-muted-foreground line-through",
        )}
      >
        <span>{r.account.name}</span>
        <span className="tabular-nums">
          <PrivacyAmount value={r.balance} currency={data.currency} />
        </span>
      </div>
    ));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className={cn(CARD, "space-y-1.5 p-4")}>
        <h3 className="text-foreground mb-2 text-sm font-semibold">
          {t("spending:reconcile.title")}
        </h3>
        {line(t("spending:reconcile.liquidity"), data.liquidity, { strong: true })}
        {line(t("spending:reconcile.cardDebt"), data.cardDebt, { minus: true })}
        {line(t("spending:reconcile.msiRemaining"), data.msiRemaining, { minus: true })}
        {line(t("spending:reconcile.envelopes"), data.envelopes, { minus: true })}
        <div className="border-border/40 border-t pt-1.5">
          {line(t("spending:reconcile.difference"), data.difference, {
            strong: true,
            cls: ok ? "text-success" : "text-destructive",
          })}
        </div>
        <p className="text-muted-foreground text-2xs pt-1">
          {ok ? t("spending:reconcile.okHint") : t("spending:reconcile.offHint")}
        </p>
        <div className="flex items-center gap-2 pt-2">
          <span className="text-muted-foreground text-xs">{t("spending:reconcile.tolerance")}</span>
          <Input
            type="number"
            step="0.01"
            value={tolerance}
            onChange={(e) => setTolerance(e.target.value)}
            className="h-7 w-24 text-end text-xs"
          />
          <Button
            size="sm"
            variant="outline"
            onClick={() => saveReconcile.mutate({ tolerance: Number(tolerance) || 0 })}
            disabled={saveReconcile.isPending}
          >
            {t("common:save")}
          </Button>
        </div>
      </section>
      <section className={cn(CARD, "space-y-1.5 p-4")}>
        <h3 className="text-foreground mb-2 text-sm font-semibold">
          {t("spending:reconcile.float")}
        </h3>
        {line(t("spending:reconcile.liquidity"), data.liquidity)}
        {line(t("spending:reconcile.taxEnvelope"), data.liquidity - data.float - data.cardDebt, {
          minus: true,
        })}
        {line(t("spending:reconcile.cardDebt"), data.cardDebt, { minus: true })}
        {line(t("spending:reconcile.float"), data.float, { strong: true })}
        <div className="flex items-center gap-2 pt-2">
          <span className="text-muted-foreground text-xs">
            {t("spending:reconcile.taxEnvelope")}
          </span>
          <ResponsiveSelect
            value={data.taxEnvelopeId ?? NO_ENVELOPE}
            onValueChange={(id) =>
              saveReconcile.mutate({ taxEnvelopeId: id === NO_ENVELOPE ? null : id })
            }
            options={[
              { value: NO_ENVELOPE, label: t("spending:envelopes.noPot") },
              ...envelopes.map((e) => ({ value: e.envelope.id, label: e.envelope.name })),
            ]}
            disabled={saveReconcile.isPending}
            triggerClassName="h-7 w-48 text-xs"
          />
        </div>
      </section>
      <section className={cn(CARD, "space-y-1 p-4")}>
        <h3 className="text-foreground mb-2 text-sm font-semibold">
          {t("spending:reconcile.liquidity")}
        </h3>
        {rows(data.cash)}
        <p className="text-muted-foreground text-2xs pt-1">
          {t("spending:reconcile.excludedHint")}
        </p>
      </section>
      <section className={cn(CARD, "space-y-1 p-4")}>
        <h3 className="text-foreground mb-2 text-sm font-semibold">
          {t("spending:reconcile.cardDebt")}
        </h3>
        {rows(data.cards)}
      </section>
      <div className="lg:col-span-2">
        <FxPendingCard currency={data.currency} />
      </div>
    </div>
  );
}
