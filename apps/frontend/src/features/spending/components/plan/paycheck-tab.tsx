import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button, PrivacyAmount, ResponsiveSelect } from "@wealthfolio/ui";
import { cn } from "@/lib/utils";
import { saveIncomePlan, type IncomePlanDocument, PLAN_KEY } from "../../adapters/income-plan";
import { PaycheckPlanCard } from "../paycheck-plan-card";
import { useEnvelopeMutations } from "../../hooks/use-envelopes";
import { evaluatePlan, expectedPaycheck, resolvePlan, round2 } from "../../lib/plan-eval";
import {
  SOURCE_BILL,
  SOURCE_REMAINDER,
  type EnvelopeSnapshot,
  type FundingSplit,
} from "../../types/envelopes";
import { CARD } from "./shared";

// ----------------------------- paycheck -----------------------------

export function PaycheckTab({
  snapshot,
  plan,
  external,
  dirty,
}: {
  snapshot: EnvelopeSnapshot;
  plan: IncomePlanDocument;
  external: Record<string, number>;
  /** The plan has unsaved edits: the figures preview them, the rule waits for the save. */
  dirty: boolean;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const m = useEnvelopeMutations();
  const expected = useMemo(() => expectedPaycheck(evaluatePlan(plan, external)), [plan, external]);
  const planRefs = useMemo(() => resolvePlan(plan, external), [plan, external]);
  const rules = snapshot.rules.filter((r) => r.active && r.splits.some((s) => s.amount != null));
  const rule = rules.find((r) => r.id === plan.paycheck?.ruleId) ?? rules[0];
  const linked = rule?.splits.find((s) => s.source === SOURCE_REMAINDER);
  const [remainderId, setRemainderId] = useState(
    linked?.envelopeId ?? plan.paycheck?.remainderEnvelopeId ?? "",
  );
  const remainder = remainderId || null;
  // The line that takes what is left: the one already linked, else the
  // envelope's first fixed line.
  const target =
    linked?.envelopeId === remainder
      ? linked
      : rule?.splits.find((s) => s.envelopeId === remainder && !s.billId && s.amount != null);
  const fixedOthers = rule
    ? round2(rule.splits.filter((s) => s !== target).reduce((sum, s) => sum + (s.amount ?? 0), 0))
    : 0;
  const currentRemainder = target?.amount ?? 0;
  const shouldBe = round2(expected - fixedOthers);
  const diff = round2(shouldBe - currentRemainder);
  const automatic = target != null && target === linked && Math.abs(diff) < 0.01;
  const envelopeName = (id: string | null) =>
    snapshot.envelopes.find((e) => e.envelope.id === id)?.envelope.name ?? "";
  // Rule lines pointing at a plan line that was renamed or removed keep their
  // last amount on the server, so name them here.
  const planRef = (s: FundingSplit) =>
    s.source && s.source !== SOURCE_BILL && s.source !== SOURCE_REMAINDER
      ? s.source.replace(/^-/, "").trim()
      : null;
  const missing = (rule?.splits ?? []).filter((s) => {
    const ref = planRef(s);
    return ref !== null && !(ref in planRefs);
  });

  const apply = useMutation({
    mutationFn: async () => {
      if (!rule || !target) return;
      // Plan first: the server works the remainder out from its saved values.
      await saveIncomePlan(
        { ...plan, paycheck: { ruleId: rule.id, remainderEnvelopeId: remainder } },
        external,
      );
      await m.updateRule.mutateAsync({
        id: rule.id,
        input: {
          name: rule.name,
          cadence: rule.cadence,
          anchorDate: rule.anchorDate,
          dayOfMonth: rule.dayOfMonth,
          incomeCategoryId: rule.incomeCategoryId,
          shortfallEnvelopeId: rule.shortfallEnvelopeId,
          splits: rule.splits.map((s) =>
            s === target
              ? { ...s, amount: shouldBe, percent: null, source: SOURCE_REMAINDER }
              : s.source === SOURCE_REMAINDER
                ? { ...s, source: null }
                : s,
          ),
          active: rule.active,
        },
      });
      void qc.invalidateQueries({ queryKey: [PLAN_KEY] });
    },
    onError: () => toast.error(t("spending:plan.saveFailed")),
  });

  const line = (label: string, v: number, strong?: boolean, minus?: boolean) => (
    <div className="flex items-center justify-between text-xs">
      <span className={strong ? "text-foreground font-medium" : "text-muted-foreground"}>
        {label}
      </span>
      <span className={cn("tabular-nums", strong && "font-semibold")}>
        {minus ? "− " : ""}
        <PrivacyAmount value={v} currency={snapshot.currency} />
      </span>
    </div>
  );

  return (
    <div className="space-y-4">
      <section className={cn(CARD, "space-y-1.5 p-4")}>
        <h3 className="text-foreground mb-2 text-sm font-semibold">
          {t("spending:plan.paycheckMath")}
        </h3>
        {line(t("spending:plan.expectedFromPlan"), expected, true)}
        {line(t("spending:plan.fixedOtherLines"), fixedOthers, false, true)}
        <div className="flex items-center gap-2 pt-1">
          <span className="text-muted-foreground text-xs">
            {t("spending:plan.remainderGoesTo")}
          </span>
          <ResponsiveSelect
            value={remainderId}
            onValueChange={setRemainderId}
            options={snapshot.envelopes.map((e) => ({
              value: e.envelope.id,
              label: e.envelope.name,
            }))}
            placeholder={t("spending:envelopes.pickPot")}
            triggerClassName="h-7 w-48 text-xs"
          />
        </div>
        {remainder && (
          <>
            {line(
              t("spending:plan.remainderShouldBe", { name: envelopeName(remainder) }),
              shouldBe,
              true,
            )}
            {line(t("spending:plan.ruleHasNow"), currentRemainder)}
            {automatic ? (
              <div className="text-success pt-1 text-xs">{t("spending:plan.inSync")}</div>
            ) : (
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-warning text-xs">
                  {Math.abs(diff) >= 0.01 ? (
                    <>
                      {t("spending:plan.offBy")}{" "}
                      <PrivacyAmount value={diff} currency={snapshot.currency} />
                    </>
                  ) : (
                    t("spending:plan.notLinked")
                  )}
                </span>
                {dirty && (
                  <span className="text-muted-foreground text-2xs">
                    {t("spending:plan.unsaved")}
                  </span>
                )}
                {/* Never write a remainder worked out from a missing or negative paycheck. */}
                <Button
                  size="sm"
                  onClick={() => apply.mutate()}
                  disabled={apply.isPending || !target || dirty || expected <= 0 || shouldBe < 0}
                >
                  {t("spending:plan.applyToRule")}
                </Button>
              </div>
            )}
          </>
        )}
        {missing.map((s, i) => (
          <p key={i} className="text-destructive text-2xs pt-1">
            {t("spending:plan.missingRef", {
              line: s.label || envelopeName(s.envelopeId),
              ref: planRef(s),
            })}
          </p>
        ))}
        {expected === 0 && (
          <p className="text-muted-foreground text-2xs pt-1">{t("spending:plan.flagLinesHint")}</p>
        )}
      </section>
      <PaycheckPlanCard snapshot={snapshot} />
    </div>
  );
}
