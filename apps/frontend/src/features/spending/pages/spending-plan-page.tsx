import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button, Icons, Skeleton } from "@wealthfolio/ui";
import { SwipablePage, type SwipablePageView } from "@/components/page";
import {
  getIncomePlan,
  saveIncomePlan,
  type IncomePlanDocument,
  PLAN_KEY,
} from "../adapters/income-plan";
import { LoadFailed } from "../components/load-failed";
import { ENVELOPES_KEY, useEnvelopeSnapshot } from "../hooks/use-envelopes";
import { useReconcile } from "../hooks/use-reconcile";
import { liquidityYield } from "../lib/plan-eval";
import { type EnvelopeSnapshot } from "../types/envelopes";
import { planExternals, type LiquidRow } from "../components/plan/shared";
import { IncomeEditor } from "../components/plan/income-editor";
import { PaycheckTab } from "../components/plan/paycheck-tab";
import { BillsTab } from "../components/plan/bills-tab";
import { ReconcileTab } from "../components/plan/reconcile-tab";

/** Live figures the plan's formulas read, and the liquid accounts they come from. */
function usePlanExternals(
  doc: IncomePlanDocument | undefined,
  snapshot: EnvelopeSnapshot | undefined,
) {
  const reconcile = useReconcile();
  const cash = reconcile.data?.cash;
  const rates = doc?.liquidity?.rates;
  const liquid = useMemo<LiquidRow[]>(
    () =>
      (cash ?? [])
        .filter((r) => !r.excluded)
        .map((r) => ({
          id: r.account.id,
          name: r.account.name,
          balance: r.balance,
          rate: rates?.[r.account.id],
        })),
    [cash, rates],
  );
  const external = useMemo(
    () => planExternals(snapshot, liquidityYield(liquid).income),
    [snapshot, liquid],
  );
  // Before the balances arrive the yield reads as zero, and a save then
  // would store a paycheck short by it.
  return { liquid, external, ready: cash !== undefined && snapshot !== undefined, reconcile };
}

/** The plan page: the spreadsheet's income block, the paycheck split, and bills annualized. */
export default function SpendingPlanPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const snapshot = useEnvelopeSnapshot();
  const planQuery = useQuery({ queryKey: [PLAN_KEY], queryFn: getIncomePlan });
  const saved = planQuery.data;
  // Unsaved edits live above the tabs, so moving to another tab keeps them.
  const [draft, setDraft] = useState<IncomePlanDocument | null>(null);
  const doc = draft ?? saved;
  const { liquid, external, ready, reconcile } = usePlanExternals(doc, snapshot.data);
  const save = useMutation({
    // The tolerance and tax envelope save on their own; a draft started
    // before such a save must not bring the old ones back.
    mutationFn: (sent: IncomePlanDocument) =>
      saveIncomePlan({ ...sent, reconcile: saved?.reconcile ?? sent.reconcile }, external),
    onSuccess: (_res, sent) => {
      qc.setQueryData([PLAN_KEY], (old: IncomePlanDocument | undefined) => ({
        ...sent,
        reconcile: old?.reconcile ?? sent.reconcile,
      }));
      // Edits typed while the save was on its way stay as the draft.
      setDraft((d) => (d === sent ? null : d));
      void qc.invalidateQueries({ queryKey: [PLAN_KEY] });
      // Rule lines that read the plan change with it.
      void qc.invalidateQueries({ queryKey: [ENVELOPES_KEY] });
      toast.success(t("spending:plan.saved"));
    },
    onError: () => toast.error(t("spending:plan.saveFailed")),
  });

  const loading = <Skeleton className="h-40 w-full" />;
  // Only with nothing to show: a failed refresh keeps the tabs and their draft.
  const failed =
    (planQuery.isError && !saved) ||
    (snapshot.isError && !snapshot.data) ||
    (reconcile.isError && !ready);
  const pane = (loaded: unknown, render: () => ReactNode) =>
    failed ? (
      <LoadFailed
        onRetry={() => {
          void planQuery.refetch();
          void snapshot.refetch();
          reconcile.refetch();
        }}
      />
    ) : loaded ? (
      render()
    ) : (
      loading
    );
  const editor = (savings: boolean) =>
    pane(doc && saved, () => (
      <IncomeEditor
        doc={doc!}
        saved={saved!}
        savings={savings}
        dirty={draft !== null}
        saving={save.isPending || !ready}
        external={external}
        liquid={liquid}
        currency={snapshot.data?.currency ?? "MXN"}
        onChange={(fn) => setDraft((d) => fn(d ?? saved!))}
        onSave={() => save.mutate(doc!)}
      />
    ));
  const toEnvelopes = (
    <Button
      variant="ghost"
      size="sm"
      aria-label={t("spending:envelopes.heading")}
      onClick={() => navigate("/spending/envelopes")}
    >
      <Icons.Wallet className="h-3.5 w-3.5 md:me-1.5" />
      <span className="hidden md:inline">{t("spending:envelopes.heading")}</span>
    </Button>
  );
  // Same swipeable tabs as the dashboard and holdings pages.
  const views: SwipablePageView[] = [
    {
      value: "income",
      label: t("spending:plan.tabIncome"),
      icon: Icons.DollarSign,
      content: editor(false),
    },
    {
      value: "paycheck",
      label: t("spending:plan.tabPaycheck"),
      icon: Icons.Banknote,
      content: pane(snapshot.data && doc, () => (
        <PaycheckTab
          snapshot={snapshot.data!}
          plan={doc!}
          external={external}
          dirty={draft !== null}
        />
      )),
    },
    {
      value: "bills",
      label: t("spending:plan.tabBills"),
      icon: Icons.Receipt,
      content: pane(snapshot.data, () => <BillsTab snapshot={snapshot.data!} />),
    },
    {
      value: "savings",
      label: t("spending:plan.tabSavings"),
      icon: Icons.PiggyBank,
      content: editor(true),
    },
    {
      value: "reconcile",
      label: t("spending:plan.tabReconcile"),
      icon: Icons.ListChecks,
      content: pane(saved, () => <ReconcileTab plan={saved!} external={external} />),
    },
  ].map((v) => ({ ...v, actions: toEnvelopes }));

  return (
    <SwipablePage
      views={views}
      defaultView="income"
      title={t("spending:plan.heading")}
      mobileActionsPlacement="header"
    />
  );
}
