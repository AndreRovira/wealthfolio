import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Badge,
  Button,
  Icons,
  PrivacyAmount,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@wealthfolio/ui";
import { useAccounts } from "@/hooks/use-accounts";
import { activityTexts, localizeActivityTypeName } from "@/lib/activity-utils";
import { cn } from "@/lib/utils";
import { LoadFailed } from "../load-failed";
import {
  useEnvelopeEntries,
  useEnvelopeFlows,
  useEnvelopeMutations,
} from "../../hooks/use-envelopes";
import { type EnvelopeBalance, type EnvelopeSnapshot } from "../../types/envelopes";
import { type Doomed, ConfirmDelete } from "./shared";

// ----------------------------- history sheet -----------------------------

/**
 * Everything that moved the envelope: its ledger entries and the activities
 * that spent from it or came back to it. Together they add up to the balance.
 */
export function HistorySheet({
  open,
  onOpenChange,
  row,
  snapshot,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: EnvelopeBalance;
  snapshot: EnvelopeSnapshot;
}) {
  const { t } = useTranslation();
  const m = useEnvelopeMutations();
  const entries = useEnvelopeEntries(open ? row.envelope.id : null);
  const flows = useEnvelopeFlows(open ? row.envelope.id : null);
  const { accounts = [] } = useAccounts({ filterActive: false, includeArchived: true });
  const [doomed, setDoomed] = useState<Doomed | null>(null);
  const rows = useMemo(() => {
    const billName = (id: string | null) => row.bills.find((b) => b.bill.id === id)?.bill.name;
    const accountName = (id: string) => accounts.find((a) => a.id === id)?.name;
    const ledger = (entries.data ?? []).map((e) => ({
      key: e.id,
      date: e.entryDate,
      kind: t(`spending:envelopes.kind_${e.kind}`),
      text: e.note,
      detail: billName(e.billId),
      amount: e.amount,
      // Only the ledger is edited here; an activity is edited where it lives.
      entryId: e.id as string | null,
    }));
    const moved = (flows.data ?? []).map((f, i) => {
      const texts = activityTexts(f.description, f.notes);
      return {
        key: `${f.activityId}:${i}`,
        date: f.date,
        kind: t(`spending:envelopes.kind_${f.amount < 0 ? "spent" : "returned"}`),
        text: texts.description ?? texts.note ?? localizeActivityTypeName(t, f.activityType),
        detail: [accountName(f.accountId), billName(f.billId)].filter(Boolean).join(" · "),
        amount: f.amount,
        entryId: null,
      };
    });
    return [...ledger, ...moved].sort((a, b) => b.date.localeCompare(a.date));
  }, [entries.data, flows.data, accounts, row.bills, t]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="inline-end" className="flex w-full flex-col sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>
            {t("spending:envelopes.history")} · {row.envelope.name}
          </SheetTitle>
        </SheetHeader>
        <dl className="grid grid-cols-3 gap-2 px-1 text-xs">
          {(
            [
              ["funded", row.funded],
              ["spent", -row.spent],
              ["balance", row.balance],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{t(`spending:envelopes.${label}`)}</dt>
              <dd className="tabular-nums">
                <PrivacyAmount value={value} currency={snapshot.currency} />
              </dd>
            </div>
          ))}
        </dl>
        <div className="divide-border/40 -mx-1 flex-1 divide-y overflow-y-auto text-xs">
          {(entries.isError || flows.isError) && (
            <LoadFailed
              onRetry={() => {
                void entries.refetch();
                void flows.refetch();
              }}
            />
          )}
          {entries.data && flows.data && rows.length === 0 && (
            <div className="text-muted-foreground p-4 text-center">
              {t("spending:envelopes.noEntries")}
            </div>
          )}
          {rows.map((r) => (
            <div key={r.key} className="flex items-center gap-2 px-2 py-2">
              <span className="text-muted-foreground w-20 shrink-0 tabular-nums">{r.date}</span>
              <span className="min-w-0 flex-1 truncate">
                <Badge variant="outline" className="text-2xs me-1.5">
                  {r.kind}
                </Badge>
                {r.text}
                {r.detail && <span className="text-muted-foreground"> · {r.detail}</span>}
              </span>
              <span
                className={cn(
                  "shrink-0 tabular-nums",
                  r.amount < 0 ? "text-destructive" : "text-success",
                )}
              >
                <PrivacyAmount value={r.amount} currency={snapshot.currency} />
              </span>
              {r.entryId ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground h-6 w-6 shrink-0 p-0"
                  aria-label={t("common:delete")}
                  onClick={() =>
                    setDoomed({
                      name: r.text || r.kind,
                      run: () => r.entryId && m.deleteEntry.mutate(r.entryId),
                    })
                  }
                >
                  <Icons.Trash className="h-3 w-3" />
                </Button>
              ) : (
                <span className="w-6 shrink-0" />
              )}
            </div>
          ))}
        </div>
        <ConfirmDelete doomed={doomed} onClose={() => setDoomed(null)} />
      </SheetContent>
    </Sheet>
  );
}
