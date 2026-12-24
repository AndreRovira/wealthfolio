import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icons,
  PrivacyAmount,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@wealthfolio/ui";
import type { TaxonomyCategory } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "../category-chips";
import { useEnvelopeMutations } from "../../hooks/use-envelopes";
import { SPENDING_THEME, tint } from "../../lib/theme";
import { billLastPaid, billShares } from "../../lib/bill-cycle";
import { type EnvelopeBalance, type EnvelopeSnapshot } from "../../types/envelopes";
import { CARD, type Doomed, ConfirmDelete } from "./shared";
import { BillDialog, EntryDialog, LinksDialog } from "./envelope-dialogs";
import { HistorySheet } from "./history-sheet";

// ----------------------------- envelope card -----------------------------

export function EnvelopeCard({
  row,
  snapshot,
  categoryMeta,
  onEdit,
}: {
  row: EnvelopeBalance;
  snapshot: EnvelopeSnapshot;
  categoryMeta: Map<string, TaxonomyCategory>;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const m = useEnvelopeMutations();
  const [open, setOpen] = useState(true);
  const [entryOpen, setEntryOpen] = useState<{ open: boolean; billId?: string | null }>({
    open: false,
  });
  const [billDialog, setBillDialog] = useState<{
    open: boolean;
    bill?: EnvelopeBalance["bills"][number]["bill"];
  }>({ open: false });
  const [linksOpen, setLinksOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [doomed, setDoomed] = useState<Doomed | null>(null);
  const accent = row.envelope.color ?? SPENDING_THEME.deep;
  const currency = snapshot.currency;
  const negative = row.balance < 0;
  const envelopeIcon =
    row.linkedCategoryIds.map((id) => categoryMeta.get(id)?.icon).find(Boolean) ?? null;
  const target = row.periodTarget;
  const periodOut = row.spentThisPeriod;
  const periodPct = target > 0 ? Math.min(1, periodOut / target) : 0;
  // ponytail: fixed 1.5 quincenas as the "carrying too much" line; make it a setting if it nags.
  const range: "short" | "surplus" | null =
    target <= 0 ? null : row.balance < 0 ? "short" : row.balance > target * 1.5 ? "surplus" : null;
  const readyCount = row.bills.filter((b) => b.state === "ready" || b.state === "overdue").length;
  // What the envelope takes in a year: its bills over their cycles, or the
  // quincena amount its rule lines add up to.
  const annual =
    row.bills.length > 0
      ? row.bills.reduce((s, b) => s + billShares(b.bill.expectedAmount, b.bill.cycle).annual, 0)
      : row.periodTarget * 24;
  // Labelled rule lines: what the envelope's quincena amount is made of.
  const components = snapshot.rules
    .filter((r) => r.active)
    .flatMap((r) => r.splits)
    .filter((s) => s.envelopeId === row.envelope.id && !s.billId && s.label && s.amount != null);

  // Quincena progress, annual total and links. Beside the name on wide screens,
  // on its own row on a phone, where the name column is too narrow to hold it.
  const meta = (
    <>
      {target > 0 ? (
        <>
          <span className="bg-muted/40 hidden h-1 w-16 shrink-0 overflow-hidden rounded-full sm:block">
            <span
              className="block h-full rounded-full"
              style={{
                width: `${periodPct * 100}%`,
                backgroundColor: periodOut > target ? "var(--destructive)" : accent,
              }}
            />
          </span>
          {t("spending:envelopes.thisPeriod")}:{" "}
          <PrivacyAmount value={periodOut} currency={currency} /> {t("spending:envelopes.of")}{" "}
          <PrivacyAmount value={target} currency={currency} />
        </>
      ) : (
        <>
          {t("spending:envelopes.thisMonth")}:{" "}
          <PrivacyAmount value={row.fundedThisMonth} currency={currency} />{" "}
          {t("spending:envelopes.in")} ·{" "}
          <PrivacyAmount value={row.spentThisMonth} currency={currency} />{" "}
          {t("spending:envelopes.out")}
        </>
      )}
      {range && (
        <span
          className={cn(
            "ms-1 rounded px-1 py-px",
            range === "short" ? "bg-destructive/15 text-destructive" : "bg-warning/15 text-warning",
          )}
        >
          {t(`spending:envelopes.${range}`)}
        </span>
      )}
      {annual !== 0 && (
        <>
          {" "}
          · {t("spending:plan.colAnnual")} <PrivacyAmount value={annual} currency={currency} />
        </>
      )}
      {row.linkedCategoryIds.length > 0 && (
        <> · {t("spending:envelopes.linkedCount", { count: row.linkedCategoryIds.length })}</>
      )}
      {readyCount > 0 && (
        <span className="text-success">
          {" "}
          · {t("spending:envelopes.readyCount", { count: readyCount })}
        </span>
      )}
    </>
  );

  return (
    <section className={cn(CARD, "overflow-hidden")}>
      <div className="flex items-center gap-2 px-3 py-2 sm:gap-3 sm:px-4">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="text-muted-foreground hover:text-foreground -ms-1 flex h-6 w-6 shrink-0 items-center justify-center rounded"
          aria-expanded={open}
          aria-label={row.envelope.name}
        >
          <Icons.ChevronRight
            className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-90")}
          />
        </button>
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
          style={{ backgroundColor: tint(accent, 0.12), color: accent }}
        >
          <CategoryIcon icon={row.envelope.icon ?? envelopeIcon} className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-foreground truncate text-sm font-semibold">{row.envelope.name}</div>
          <div className="text-muted-foreground text-2xs hidden items-center gap-1.5 truncate tabular-nums sm:flex">
            {meta}
          </div>
        </div>
        <div className="text-end">
          <div className={cn("text-sm font-semibold tabular-nums", negative && "text-destructive")}>
            <PrivacyAmount value={row.balance} currency={currency} />
          </div>
          <div className="text-muted-foreground text-2xs tracking-wide uppercase">
            {t("spending:envelopes.balance")}
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground h-7 w-7 shrink-0 p-0"
                aria-label={t("spending:envelopes.actions")}
              />
            }
          >
            <Icons.MoreVertical className="h-4 w-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem className="text-xs" onClick={() => setEntryOpen({ open: true })}>
              <Icons.Plus className="me-2 h-3.5 w-3.5" />
              {t("spending:envelopes.fundOrAdjust")}
            </DropdownMenuItem>
            <DropdownMenuItem className="text-xs" onClick={() => setBillDialog({ open: true })}>
              <Icons.Receipt className="me-2 h-3.5 w-3.5" />
              {t("spending:envelopes.addBill")}
            </DropdownMenuItem>
            <DropdownMenuItem className="text-xs" onClick={() => setLinksOpen(true)}>
              <Icons.Link className="me-2 h-3.5 w-3.5" />
              {t("spending:envelopes.linkCategories")}
            </DropdownMenuItem>
            <DropdownMenuItem className="text-xs" onClick={() => setHistoryOpen(true)}>
              <Icons.History className="me-2 h-3.5 w-3.5" />
              {t("spending:envelopes.history")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-xs" onClick={onEdit}>
              <Icons.Pencil className="me-2 h-3.5 w-3.5" />
              {t("common:edit")}
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-destructive focus:text-destructive text-xs"
              onClick={() => setConfirmDelete(true)}
            >
              <Icons.Trash className="me-2 h-3.5 w-3.5" />
              {t("common:delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="text-muted-foreground text-2xs px-3 pb-2 tabular-nums sm:hidden">
        {target > 0 && (
          <span className="bg-muted/40 mb-1.5 block h-1 overflow-hidden rounded-full">
            <span
              className="block h-full rounded-full"
              style={{
                width: `${periodPct * 100}%`,
                backgroundColor: periodOut > target ? "var(--destructive)" : accent,
              }}
            />
          </span>
        )}
        {meta}
      </div>

      {open && components.length > 0 && (
        <div className="border-border/60 divide-border/40 divide-y border-t">
          <div className="text-muted-foreground text-2xs hidden items-center gap-3 px-4 py-1 tracking-wide uppercase sm:flex">
            <span className="w-5 shrink-0" aria-hidden />
            <span className="flex-1" />
            <span className="w-24 shrink-0 text-end">{t("spending:plan.colAnnual")}</span>
            <span className="w-24 shrink-0 text-end">{t("spending:plan.colQuincena")}</span>
            <span className="w-6 shrink-0" aria-hidden />
          </div>
          {components.map((c, i) => (
            <div key={i} className="flex items-center gap-2 px-3 py-1.5 text-xs sm:gap-3 sm:px-4">
              <span className="h-5 w-5 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="text-foreground block truncate">
                  {c.label}
                  {c.source && (
                    <span className="bg-muted text-muted-foreground text-2xs ms-1.5 rounded px-1 py-px font-mono">
                      ={c.source}
                    </span>
                  )}
                </span>
                <span className="text-muted-foreground text-2xs block tabular-nums sm:hidden">
                  {t("spending:plan.colAnnual")}{" "}
                  <PrivacyAmount value={(c.amount ?? 0) * 24} currency={currency} />
                </span>
              </span>
              <span className="text-muted-foreground hidden w-24 shrink-0 text-end tabular-nums sm:inline">
                <PrivacyAmount value={(c.amount ?? 0) * 24} currency={currency} />
              </span>
              <span
                className={cn(
                  "w-24 shrink-0 text-end tabular-nums",
                  (c.amount ?? 0) < 0 ? "text-muted-foreground" : "text-foreground",
                )}
              >
                <PrivacyAmount value={c.amount ?? 0} currency={currency} />
              </span>
              <span className="w-6 shrink-0" aria-hidden />
            </div>
          ))}
        </div>
      )}

      {open && row.bills.length > 0 && (
        <div className="border-border/60 divide-border/40 divide-y border-t">
          <div className="text-muted-foreground text-2xs hidden items-center gap-3 px-4 py-1 tracking-wide uppercase sm:flex">
            <span className="w-5 shrink-0" aria-hidden />
            <span className="flex-1" />
            <span className="hidden w-24 shrink-0 text-end lg:inline">
              {t("spending:plan.colLastPaid")}
            </span>
            <span className="w-20 shrink-0" aria-hidden />
            <span className="w-24 shrink-0 text-end">{t("spending:envelopes.expectedAmount")}</span>
            <span className="w-24 shrink-0 text-end">{t("spending:plan.colAnnual")}</span>
            <span className="w-24 shrink-0 text-end">{t("spending:envelopes.balance")}</span>
            <span className="w-6 shrink-0" aria-hidden />
          </div>
          {row.bills.map((b) => {
            const billAnnual = billShares(b.bill.expectedAmount, b.bill.cycle).annual;
            const paid = billLastPaid(b);
            const ready = b.state === "ready" || b.state === "overdue";
            const past = b.state === "overdue" || b.state === "underfunded";
            const pct =
              b.bill.expectedAmount > 0
                ? Math.max(0, Math.min(1, b.balance / b.bill.expectedAmount))
                : 0;
            const icon = b.linkedCategoryIds.map((id) => categoryMeta.get(id)).find((c) => c?.icon);
            return (
              <div
                key={b.bill.id}
                className={cn(
                  "hover:bg-muted/15 flex items-center gap-2 px-3 py-1.5 text-xs sm:gap-3 sm:px-4",
                  ready && "bg-success/5",
                )}
              >
                <span
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md"
                  style={{
                    backgroundColor: tint(icon?.color ?? accent, 0.12),
                    color: icon?.color ?? accent,
                  }}
                  aria-hidden
                >
                  <CategoryIcon icon={icon?.icon ?? null} className="h-3 w-3" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="text-foreground block truncate">
                    {b.bill.name}
                    {b.daysLeft !== null && (
                      <span
                        className={cn(
                          "ms-1.5 rounded px-1 py-px text-2xs",
                          b.state === "overdue"
                            ? "bg-destructive/15 text-destructive"
                            : b.state === "underfunded" || b.daysLeft <= 7
                              ? "bg-warning-subtle text-warning-subtle-foreground"
                              : "bg-muted text-muted-foreground",
                        )}
                      >
                        {b.state === "overdue"
                          ? t("spending:envelopes.overdue")
                          : b.state === "underfunded"
                            ? t("spending:envelopes.underfunded")
                            : b.daysLeft === 0
                              ? t("spending:envelopes.dueToday")
                              : t("spending:envelopes.dueIn", { count: b.daysLeft })}
                      </span>
                    )}
                    {b.state === "ready" && (
                      <span className="bg-success/15 text-success text-2xs ms-1.5 rounded px-1 py-px">
                        {t("spending:envelopes.ready")}
                      </span>
                    )}
                  </span>
                  <span className="text-muted-foreground text-2xs block tabular-nums lg:hidden">
                    <span className="sm:hidden">
                      {t("spending:plan.colAnnual")}{" "}
                      <PrivacyAmount value={billAnnual} currency={currency} />
                      {paid.date && " · "}
                    </span>
                    {paid.date && (
                      <>
                        {paid.recorded
                          ? t("spending:plan.colLastPaid")
                          : t("spending:envelopes.savingSince")}{" "}
                        {paid.date}
                      </>
                    )}
                  </span>
                </span>
                <span
                  className={cn(
                    "text-muted-foreground hidden w-24 shrink-0 text-end tabular-nums lg:inline",
                    !paid.recorded && "italic",
                  )}
                  title={
                    paid.date && !paid.recorded
                      ? t("spending:envelopes.savingSinceHint")
                      : undefined
                  }
                >
                  {paid.date ?? "—"}
                </span>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <div className="bg-muted/50 hidden h-1.5 w-20 shrink-0 overflow-hidden rounded-full sm:block" />
                    }
                  >
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${pct * 100}%`,
                        backgroundColor:
                          past && b.state === "overdue"
                            ? "var(--destructive)"
                            : ready
                              ? "var(--success)"
                              : accent,
                        boxShadow: ready && !past ? "0 0 6px var(--success)" : undefined,
                      }}
                    />
                  </TooltipTrigger>
                  <TooltipContent side="top" sideOffset={4} className="text-xs">
                    <PrivacyAmount value={b.balance} currency={currency} /> /{" "}
                    <PrivacyAmount value={b.bill.expectedAmount} currency={currency} />
                  </TooltipContent>
                </Tooltip>
                <span className="text-muted-foreground hidden w-24 shrink-0 text-end tabular-nums sm:inline">
                  <PrivacyAmount value={b.bill.expectedAmount} currency={currency} />
                </span>
                <span className="text-muted-foreground hidden w-24 shrink-0 text-end tabular-nums sm:inline">
                  <PrivacyAmount value={billAnnual} currency={currency} />
                </span>
                <span
                  className={cn(
                    "w-24 shrink-0 text-end font-medium tabular-nums",
                    b.balance < 0
                      ? "text-destructive"
                      : b.state === "ready"
                        ? "text-success"
                        : "text-foreground",
                  )}
                >
                  <PrivacyAmount value={b.balance} currency={currency} />
                </span>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground h-6 w-6 shrink-0 p-0"
                        aria-label={t("spending:envelopes.actions")}
                      />
                    }
                  >
                    <Icons.MoreHorizontal className="h-3.5 w-3.5" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuItem
                      className="text-xs"
                      onClick={() => setEntryOpen({ open: true, billId: b.bill.id })}
                    >
                      <Icons.Plus className="me-2 h-3.5 w-3.5" />
                      {t("spending:envelopes.fundOrAdjust")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-xs"
                      disabled={!b.bill.nextDue || m.markBillPaid.isPending}
                      onClick={() => m.markBillPaid.mutate(b.bill.id)}
                    >
                      <Icons.Check className="me-2 h-3.5 w-3.5" />
                      {t("spending:envelopes.markPaid")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-xs"
                      onClick={() => setBillDialog({ open: true, bill: b.bill })}
                    >
                      <Icons.Pencil className="me-2 h-3.5 w-3.5" />
                      {t("common:edit")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive text-xs"
                      onClick={() =>
                        setDoomed({ name: b.bill.name, run: () => m.deleteBill.mutate(b.bill.id) })
                      }
                    >
                      <Icons.Trash className="me-2 h-3.5 w-3.5" />
                      {t("common:delete")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            );
          })}
        </div>
      )}

      {entryOpen.open && (
        <EntryDialog
          open
          onOpenChange={(o) => setEntryOpen((s) => ({ ...s, open: o }))}
          row={row}
          billId={entryOpen.billId ?? null}
        />
      )}
      {billDialog.open && (
        <BillDialog
          open
          onOpenChange={(o) => setBillDialog((s) => ({ ...s, open: o }))}
          envelopeId={row.envelope.id}
          bill={billDialog.bill}
        />
      )}
      {linksOpen && <LinksDialog open onOpenChange={setLinksOpen} row={row} />}
      {historyOpen && (
        <HistorySheet open onOpenChange={setHistoryOpen} row={row} snapshot={snapshot} />
      )}
      <ConfirmDelete doomed={doomed} onClose={() => setDoomed(null)} />
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("spending:envelopes.deleteTitle", { name: row.envelope.name })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t("spending:envelopes.deleteDesc")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common:cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => m.deleteEnvelope.mutate(row.envelope.id)}>
              {t("common:delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
