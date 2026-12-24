import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Icons,
  Input,
  Label,
  ResponsiveSelect,
  useBalancePrivacy,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@wealthfolio/ui";
import { Switch } from "@wealthfolio/ui/components/ui/switch";
import { useTaxonomy } from "@/hooks/use-taxonomies";
import { cn } from "@/lib/utils";
import { useEnvelopeMutations } from "../../hooks/use-envelopes";
import {
  SOURCE_BILL,
  type EnvelopeSnapshot,
  type FundingCadence,
  type FundingRule,
  type FundingSplit,
} from "../../types/envelopes";
import {
  INCOME_TAXONOMY,
  CARD,
  today,
  potKey,
  parsePot,
  potOptions,
  potLabel,
  Field,
  type Doomed,
  ConfirmDelete,
} from "./shared";

// ----------------------------- rules -----------------------------

export function RulesSheet({
  open,
  onOpenChange,
  snapshot,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  snapshot: EnvelopeSnapshot | undefined;
}) {
  const { t } = useTranslation();
  const { isBalanceHidden } = useBalancePrivacy();
  const m = useEnvelopeMutations();
  const [editing, setEditing] = useState<{ open: boolean; rule?: FundingRule }>({ open: false });
  const [doomed, setDoomed] = useState<Doomed | null>(null);
  const cadenceLabel: Record<FundingCadence, string> = {
    biweekly: t("spending:envelopes.cadenceBiweekly"),
    semimonthly: t("spending:envelopes.cadenceSemimonthly"),
    monthly: t("spending:envelopes.cadenceMonthly"),
    on_income: t("spending:envelopes.cadenceOnIncome"),
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="inline-end" className="flex w-full flex-col sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{t("spending:envelopes.rules")}</SheetTitle>
        </SheetHeader>
        <p className="text-muted-foreground text-xs">{t("spending:envelopes.rulesHint")}</p>
        <div className="flex-1 space-y-2 overflow-y-auto">
          {snapshot?.rules.length === 0 && (
            <div className="text-muted-foreground p-4 text-center text-xs">
              {t("spending:envelopes.noRules")}
            </div>
          )}
          {snapshot?.rules.map((r) => (
            <div key={r.id} className={cn(CARD, "flex items-center gap-2 px-3 py-2 text-xs")}>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">
                  {r.name}
                  {!r.active && (
                    <Badge variant="outline" className="text-2xs ms-2">
                      {t("spending:envelopes.inactive")}
                    </Badge>
                  )}
                </div>
                <div className="text-muted-foreground truncate">
                  {cadenceLabel[r.cadence]}
                  {(r.cadence === "biweekly" || r.cadence === "semimonthly") &&
                    r.anchorDate &&
                    ` · ${t("spending:envelopes.from")} ${r.anchorDate}`}
                  {r.cadence === "monthly" &&
                    r.dayOfMonth != null &&
                    ` · ${t("spending:envelopes.dueDay", { day: r.dayOfMonth })}`}
                  {" · "}
                  {r.splits
                    .map(
                      (s) =>
                        `${s.label ?? potLabel(snapshot, s.envelopeId, s.billId ?? null)} ${s.amount == null ? `${s.percent ?? 0}%` : isBalanceHidden ? "••••" : s.amount}`,
                    )
                    .join(", ")}
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0"
                aria-label={t("common:edit")}
                onClick={() => setEditing({ open: true, rule: r })}
              >
                <Icons.Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive h-7 w-7 p-0"
                aria-label={t("common:delete")}
                onClick={() => setDoomed({ name: r.name, run: () => m.deleteRule.mutate(r.id) })}
              >
                <Icons.Trash className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
        <Button size="sm" onClick={() => setEditing({ open: true })}>
          <Icons.Plus className="me-1.5 h-3.5 w-3.5" />
          {t("spending:envelopes.newRule")}
        </Button>
        {editing.open && (
          <RuleDialog
            open
            onOpenChange={(o) => setEditing((s) => ({ ...s, open: o }))}
            rule={editing.rule}
            snapshot={snapshot}
          />
        )}
        <ConfirmDelete doomed={doomed} onClose={() => setDoomed(null)} />
      </SheetContent>
    </Sheet>
  );
}

export function RuleDialog({
  open,
  onOpenChange,
  rule,
  snapshot,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rule?: FundingRule;
  snapshot: EnvelopeSnapshot | undefined;
}) {
  const { t } = useTranslation();
  const m = useEnvelopeMutations();
  const income = useTaxonomy(INCOME_TAXONOMY);
  const pots = useMemo(() => potOptions(snapshot), [snapshot]);
  const [name, setName] = useState(rule?.name ?? "");
  const [anchor, setAnchor] = useState(rule?.anchorDate ?? today());
  const [incomeCategory, setIncomeCategory] = useState(rule?.incomeCategoryId ?? "");
  const [shortfall, setShortfall] = useState(rule?.shortfallEnvelopeId ?? "");
  const [active, setActive] = useState(rule?.active ?? true);
  const [splits, setSplits] = useState<FundingSplit[]>(rule?.splits ?? []);
  const incomeOptions = (income.data?.categories ?? [])
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((c) => ({ value: c.id, label: c.parentId ? `  ${c.name}` : c.name }));

  const save = async () => {
    const input = {
      name,
      // The only cadence the server takes: every split follows a deposit.
      cadence: "on_income" as const,
      anchorDate: anchor || null,
      dayOfMonth: null,
      incomeCategoryId: incomeCategory || null,
      shortfallEnvelopeId: shortfall || null,
      splits: splits
        .filter((s) => s.envelopeId)
        .map((s) => ({
          ...s,
          label: s.billId ? null : s.label?.trim() || null,
          source: s.source?.trim() || null,
        })),
      active,
    };
    if (rule) await m.updateRule.mutateAsync({ id: rule.id, input });
    else await m.createRule.mutateAsync(input);
    onOpenChange(false);
  };

  const setSplit = (i: number, patch: Partial<FundingSplit>) =>
    setSplits((prev) => prev.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {rule ? t("spending:envelopes.editRule") : t("spending:envelopes.newRule")}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("spending:envelopes.name")}>
              <Input value={name} onChange={(ev) => setName(ev.target.value)} autoFocus />
            </Field>
            <Field label={t("spending:envelopes.since")}>
              <Input type="date" value={anchor} onChange={(ev) => setAnchor(ev.target.value)} />
            </Field>
            <Field label={t("spending:envelopes.incomeCategory")}>
              <ResponsiveSelect
                value={incomeCategory}
                onValueChange={setIncomeCategory}
                options={incomeOptions}
                placeholder={t("spending:envelopes.pickCategory")}
              />
            </Field>
            <Field label={t("spending:envelopes.shortfallEnvelope")}>
              <ResponsiveSelect
                value={shortfall}
                onValueChange={setShortfall}
                options={[
                  { value: "", label: t("spending:envelopes.plan.none") },
                  ...(snapshot?.envelopes ?? []).map((e) => ({
                    value: e.envelope.id,
                    label: e.envelope.name,
                  })),
                ]}
                placeholder={t("spending:envelopes.plan.none")}
              />
            </Field>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">{t("spending:envelopes.splits")}</Label>
            <p className="text-muted-foreground text-2xs">
              {t("spending:envelopes.splitHintIncome")} {t("spending:envelopes.splitHintSource")}
            </p>
            {splits.map((s, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <ResponsiveSelect
                  value={potKey(s.envelopeId, s.billId)}
                  onValueChange={(v) => {
                    const p = parsePot(v);
                    setSplit(i, { envelopeId: p.envelopeId, billId: p.billId });
                  }}
                  options={pots}
                  placeholder={t("spending:envelopes.pickPot")}
                  triggerClassName="h-8 min-w-32 flex-1 text-xs"
                />
                {!s.billId && (
                  <Input
                    className="h-8 w-24 text-xs"
                    placeholder={t("spending:envelopes.lineLabel")}
                    value={s.label ?? ""}
                    onChange={(ev) => setSplit(i, { label: ev.target.value })}
                  />
                )}
                <button
                  type="button"
                  className="text-muted-foreground hover:text-foreground w-4 font-mono text-xs"
                  title={t("spending:envelopes.lineSource")}
                  aria-label={t("spending:envelopes.lineSource")}
                  aria-pressed={s.source != null}
                  onClick={() =>
                    setSplit(
                      i,
                      s.source != null
                        ? { source: null }
                        : { source: s.billId ? SOURCE_BILL : "", percent: null },
                    )
                  }
                >
                  {s.source != null ? "=" : "#"}
                </button>
                {s.source != null ? (
                  <>
                    <Input
                      className="h-8 w-28 font-mono text-xs"
                      placeholder={t("spending:envelopes.sourcePlaceholder")}
                      value={s.source}
                      onChange={(ev) => setSplit(i, { source: ev.target.value })}
                    />
                    <span className="text-muted-foreground w-20 truncate text-end text-xs tabular-nums">
                      {s.amount ?? ""}
                    </span>
                  </>
                ) : (
                  <>
                    <Input
                      type="number"
                      step="0.01"
                      className="h-8 w-28 text-end text-xs tabular-nums"
                      placeholder={t("spending:envelopes.amount")}
                      value={s.amount ?? ""}
                      onChange={(ev) =>
                        setSplit(i, {
                          amount: ev.target.value === "" ? null : Number(ev.target.value),
                          percent: null,
                        })
                      }
                    />
                    <Input
                      type="number"
                      step="0.01"
                      className="h-8 w-20 text-end text-xs tabular-nums"
                      placeholder="%"
                      value={s.percent ?? ""}
                      onChange={(ev) =>
                        setSplit(i, {
                          percent: ev.target.value === "" ? null : Number(ev.target.value),
                          amount: null,
                        })
                      }
                    />
                  </>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 p-0"
                  aria-label={t("common:delete")}
                  onClick={() => setSplits((prev) => prev.filter((_, j) => j !== i))}
                >
                  <Icons.X className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setSplits((prev) => [
                  ...prev,
                  { envelopeId: "", billId: null, amount: null, percent: null },
                ])
              }
            >
              <Icons.Plus className="me-1.5 h-3.5 w-3.5" />
              {t("spending:envelopes.addSplit")}
            </Button>
          </div>
          <label className="flex items-center justify-between gap-3 text-xs">
            <span className="text-foreground">{t("spending:envelopes.active")}</span>
            <Switch checked={active} onCheckedChange={setActive} />
          </label>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("common:cancel")}
          </Button>
          <Button
            onClick={() => void save()}
            disabled={!name.trim() || splits.length === 0 || m.busy}
          >
            {t("common:save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
