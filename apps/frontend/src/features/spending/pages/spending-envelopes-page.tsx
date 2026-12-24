import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate } from "react-router-dom";
import {
  Button,
  Icons,
  Page,
  PageContent,
  PageHeader,
  PrivacyAmount,
  Skeleton,
} from "@wealthfolio/ui";
import { useTaxonomy } from "@/hooks/use-taxonomies";
import { cn } from "@/lib/utils";
import { SavingsPlanCard } from "../components/savings-plan-card";
import { LoadFailed } from "../components/load-failed";
import { useEnvelopeSnapshot } from "../hooks/use-envelopes";
import { useSpendingSettings } from "../hooks/use-spending-settings";
import { type EnvelopeBalance, type EnvelopeSnapshot } from "../types/envelopes";
import { SPENDING_TAXONOMY, CARD } from "../components/envelopes/shared";
import { EnvelopeCard } from "../components/envelopes/envelope-card";
import { EnvelopeDialog, MoveDialog } from "../components/envelopes/envelope-dialogs";
import { PendingIncomeSection } from "../components/envelopes/pending-income";
import { RulesSheet } from "../components/envelopes/rules-sheet";

export default function SpendingEnvelopesPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isEnabled, isLoading: settingsLoading } = useSpendingSettings();
  const snapshot = useEnvelopeSnapshot();
  const taxonomy = useTaxonomy(SPENDING_TAXONOMY);
  const categoryMeta = useMemo(
    () => new Map((taxonomy.data?.categories ?? []).map((c) => [c.id, c])),
    [taxonomy.data?.categories],
  );
  const [envelopeDialog, setEnvelopeDialog] = useState<{ open: boolean; row?: EnvelopeBalance }>({
    open: false,
  });
  const [rulesOpen, setRulesOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);

  if (!settingsLoading && !isEnabled) {
    return <Navigate to="/dashboard?tab=spending" replace />;
  }

  const data = snapshot.data;
  return (
    <Page>
      <PageHeader
        heading={t("spending:envelopes.heading")}
        text={t("spending:envelopes.subheading")}
        onBack={() => {
          if (window.history.length > 1) navigate(-1);
          else navigate("/dashboard?tab=spending");
        }}
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => navigate("/spending/budget")}>
              <Icons.FileText className="me-1.5 h-3.5 w-3.5" />
              {t("spending:plan.heading")}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setRulesOpen(true)}>
              <Icons.Refresh className="me-1.5 h-3.5 w-3.5" />
              {t("spending:envelopes.rules")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setMoveOpen(true)}
              disabled={!data || data.envelopes.length < 2}
            >
              <Icons.ArrowRight className="me-1.5 h-3.5 w-3.5" />
              {t("spending:envelopes.move")}
            </Button>
            <Button size="sm" onClick={() => setEnvelopeDialog({ open: true })}>
              <Icons.Plus className="me-1.5 h-3.5 w-3.5" />
              {t("spending:envelopes.newEnvelope")}
            </Button>
          </div>
        }
      />
      <PageContent className="space-y-5">
        {snapshot.isLoading && (
          <div className="space-y-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        )}
        {snapshot.isError && <LoadFailed onRetry={() => void snapshot.refetch()} />}
        {(snapshot.data?.quality.missingFxTransactions ?? 0) > 0 && (
          <p className="text-destructive text-sm" role="alert">
            {t("spending:envelopes.missingFx", {
              count: snapshot.data?.quality.missingFxTransactions,
              currencies: snapshot.data?.quality.missingFxCurrencies.join(", "),
            })}
          </p>
        )}
        {data && data.pendingIncome.length > 0 && <PendingIncomeSection snapshot={data} />}
        {data && (
          <>
            <TotalsStrip snapshot={data} />
            {data.envelopes.length === 0 ? (
              <div className={cn(CARD, "text-muted-foreground p-6 text-center text-sm")}>
                {t("spending:envelopes.empty")}
              </div>
            ) : (
              data.envelopes.map((row) => (
                <EnvelopeCard
                  key={row.envelope.id}
                  row={row}
                  snapshot={data}
                  categoryMeta={categoryMeta}
                  onEdit={() => setEnvelopeDialog({ open: true, row })}
                />
              ))
            )}
            <SavingsPlanCard />
          </>
        )}
      </PageContent>

      {/* Dialogs mount only while open, so each opening starts from current data and today's date. */}
      {envelopeDialog.open && (
        <EnvelopeDialog
          open
          row={envelopeDialog.row}
          onOpenChange={(open) => setEnvelopeDialog((s) => ({ ...s, open }))}
        />
      )}
      {moveOpen && <MoveDialog open onOpenChange={setMoveOpen} snapshot={data} />}
      <RulesSheet open={rulesOpen} onOpenChange={setRulesOpen} snapshot={data} />
    </Page>
  );
}

// ----------------------------- totals -----------------------------

function TotalsStrip({ snapshot }: { snapshot: EnvelopeSnapshot }) {
  const { t } = useTranslation();
  const funded = snapshot.envelopes.reduce((s, e) => s + e.fundedThisMonth, 0);
  const spent = snapshot.envelopes.reduce((s, e) => s + e.spentThisMonth, 0);
  const cell = (label: string, value: number, strong?: boolean) => (
    <div className="min-w-0">
      <div className="text-muted-foreground text-2xs tracking-wide uppercase">{label}</div>
      <div
        className={cn(
          "truncate text-sm tabular-nums",
          strong && "font-semibold",
          value < 0 && "text-destructive",
        )}
      >
        <PrivacyAmount value={value} currency={snapshot.currency} />
      </div>
    </div>
  );
  return (
    <div className={cn(CARD, "grid grid-cols-3 gap-4 px-4 py-3")}>
      {cell(t("spending:envelopes.fundedThisMonth"), funded)}
      {cell(t("spending:envelopes.spentThisMonth"), spent)}
      {cell(t("spending:envelopes.totalBalance"), snapshot.totalBalance, true)}
    </div>
  );
}
