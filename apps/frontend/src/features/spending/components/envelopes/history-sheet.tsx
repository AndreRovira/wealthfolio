import { useState } from "react";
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
import { cn } from "@/lib/utils";
import { LoadFailed } from "../load-failed";
import { useEnvelopeEntries, useEnvelopeMutations } from "../../hooks/use-envelopes";
import { type EnvelopeBalance, type EnvelopeSnapshot } from "../../types/envelopes";
import { type Doomed, ConfirmDelete } from "./shared";

// ----------------------------- history sheet -----------------------------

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
  const [doomed, setDoomed] = useState<Doomed | null>(null);
  const billName = (id: string | null) => row.bills.find((b) => b.bill.id === id)?.bill.name;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="inline-end" className="flex w-full flex-col sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>
            {t("spending:envelopes.history")} · {row.envelope.name}
          </SheetTitle>
        </SheetHeader>
        <div className="divide-border/40 -mx-1 flex-1 divide-y overflow-y-auto text-xs">
          {entries.isError && <LoadFailed onRetry={() => void entries.refetch()} />}
          {entries.data?.length === 0 && (
            <div className="text-muted-foreground p-4 text-center">
              {t("spending:envelopes.noEntries")}
            </div>
          )}
          {entries.data?.map((e) => (
            <div key={e.id} className="flex items-center gap-2 px-2 py-2">
              <span className="text-muted-foreground w-20 shrink-0 tabular-nums">
                {e.entryDate}
              </span>
              <span className="min-w-0 flex-1 truncate">
                <Badge variant="outline" className="text-2xs me-1.5">
                  {t(`spending:envelopes.kind_${e.kind}`)}
                </Badge>
                {e.note}
                {e.billId && <span className="text-muted-foreground"> · {billName(e.billId)}</span>}
              </span>
              <span
                className={cn(
                  "shrink-0 tabular-nums",
                  e.amount < 0 ? "text-destructive" : "text-success",
                )}
              >
                <PrivacyAmount value={e.amount} currency={snapshot.currency} />
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground h-6 w-6 shrink-0 p-0"
                aria-label={t("common:delete")}
                onClick={() =>
                  setDoomed({
                    name: e.note || t(`spending:envelopes.kind_${e.kind}`),
                    run: () => m.deleteEntry.mutate(e.id),
                  })
                }
              >
                <Icons.Trash className="h-3 w-3" />
              </Button>
            </div>
          ))}
        </div>
        <ConfirmDelete doomed={doomed} onClose={() => setDoomed(null)} />
      </SheetContent>
    </Sheet>
  );
}
