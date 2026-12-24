import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Input, PrivacyAmount } from "@wealthfolio/ui";
import { cn } from "@/lib/utils";
import { useEnvelopeMutations } from "../../hooks/use-envelopes";
import { type EnvelopeSnapshot, type PendingIncome } from "../../types/envelopes";
import { CARD, potLabel, num } from "./shared";

// ----------------------------- pending income -----------------------------

export function PendingIncomeSection({ snapshot }: { snapshot: EnvelopeSnapshot }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      <h3 className="text-muted-foreground text-2xs font-semibold tracking-wide uppercase">
        {t("spending:envelopes.pendingIncome")}
      </h3>
      {snapshot.pendingIncome.map((p) => (
        <PendingIncomeCard
          key={`${p.ruleId}:${p.activityId}:${JSON.stringify(p.proposed)}`}
          item={p}
          snapshot={snapshot}
        />
      ))}
    </div>
  );
}

export function PendingIncomeCard({
  item,
  snapshot,
}: {
  item: PendingIncome;
  snapshot: EnvelopeSnapshot;
}) {
  const { t } = useTranslation();
  const m = useEnvelopeMutations();
  const [amounts, setAmounts] = useState(item.proposed.map((p) => String(p.amount)));
  const total = amounts.reduce((s, a) => s + num(a), 0);
  const apply = () =>
    m.applyIncome.mutate({
      ruleId: item.ruleId,
      activityId: item.activityId,
      entryDate: item.date,
      splits: item.proposed.map((p, i) => ({ ...p, amount: num(amounts[i]) })),
    });
  return (
    <div className={cn(CARD, "space-y-2 px-4 py-3")}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span>
          <span className="font-semibold">{item.ruleName}</span>
          <span className="text-muted-foreground"> · {item.date}</span>
        </span>
        <span className="font-semibold tabular-nums">
          <PrivacyAmount value={item.amount} currency={snapshot.currency} />
        </span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {item.proposed.map((p, i) => (
          <div
            key={`${p.envelopeId}|${p.billId ?? ""}`}
            className="flex items-center gap-2 text-xs"
          >
            <span className="min-w-0 flex-1 truncate">
              {potLabel(snapshot, p.envelopeId, p.billId)}
            </span>
            <Input
              type="number"
              step="0.01"
              value={amounts[i]}
              onChange={(ev) =>
                setAmounts((prev) => prev.map((a, j) => (j === i ? ev.target.value : a)))
              }
              className="h-7 w-32 text-end text-xs tabular-nums"
            />
          </div>
        ))}
      </div>
      <div className="flex items-center justify-end gap-3 text-xs">
        <span
          className={cn(
            "text-muted-foreground tabular-nums",
            Math.abs(total - item.amount) > 0.005 && "text-warning",
          )}
        >
          {t("spending:envelopes.splitTotal")}:{" "}
          <PrivacyAmount value={total} currency={snapshot.currency} />
        </span>
        <Button size="sm" onClick={apply} disabled={m.applyIncome.isPending}>
          {t("spending:envelopes.applySplit")}
        </Button>
      </div>
    </div>
  );
}
