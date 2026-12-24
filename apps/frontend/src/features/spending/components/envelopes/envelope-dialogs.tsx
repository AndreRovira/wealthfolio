import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  ResponsiveSelect,
} from "@wealthfolio/ui";
import { Switch } from "@wealthfolio/ui/components/ui/switch";
import { useTaxonomy } from "@/hooks/use-taxonomies";
import type { TaxonomyCategory } from "@/lib/types";
import { useEnvelopeMutations } from "../../hooks/use-envelopes";
import { cycleMonths } from "../../lib/bill-cycle";
import {
  type EnvelopeBalance,
  type EnvelopeCategoryLink,
  type EnvelopeSnapshot,
} from "../../types/envelopes";
import {
  SPENDING_TAXONOMY,
  SAVINGS_TAXONOMY,
  DEFAULT_COLOR,
  today,
  parsePot,
  potOptions,
  Field,
  num,
} from "./shared";

// ----------------------------- envelope dialog -----------------------------

export function EnvelopeDialog({
  open,
  onOpenChange,
  row,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row?: EnvelopeBalance;
}) {
  const { t } = useTranslation();
  const m = useEnvelopeMutations();
  const e = row?.envelope;
  const [name, setName] = useState(e?.name ?? "");
  const [color, setColor] = useState(e?.color ?? DEFAULT_COLOR);
  const [startDate, setStartDate] = useState(e?.startDate ?? today());
  const [allowNegative, setAllowNegative] = useState(e?.allowNegative ?? false);
  const [opening, setOpening] = useState("");

  const save = async () => {
    const input = { name, color, startDate, allowNegative, icon: e?.icon };
    if (e) {
      await m.updateEnvelope.mutateAsync({ id: e.id, input });
    } else {
      const created = await m.createEnvelope.mutateAsync(input);
      if (num(opening) !== 0) {
        await m.addEntry.mutateAsync({
          envelopeId: (created as { id: string }).id,
          entryDate: startDate,
          amount: num(opening),
          kind: "adjustment",
          note: t("spending:envelopes.openingBalance"),
        });
      }
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {e ? t("spending:envelopes.editEnvelope") : t("spending:envelopes.newEnvelope")}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Field label={t("spending:envelopes.name")}>
            <Input value={name} onChange={(ev) => setName(ev.target.value)} autoFocus />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("spending:envelopes.color")}>
              <Input
                type="color"
                value={color}
                onChange={(ev) => setColor(ev.target.value)}
                className="h-9 p-1"
              />
            </Field>
            <Field label={t("spending:envelopes.startDate")}>
              <Input
                type="date"
                value={startDate}
                onChange={(ev) => setStartDate(ev.target.value)}
              />
            </Field>
          </div>
          {!e && (
            <Field label={t("spending:envelopes.openingBalance")}>
              <Input
                type="number"
                step="0.01"
                value={opening}
                onChange={(ev) => setOpening(ev.target.value)}
                placeholder="0"
              />
            </Field>
          )}
          <label className="flex items-center justify-between gap-3 text-xs">
            <span>
              <span className="text-foreground block">{t("spending:envelopes.allowNegative")}</span>
              <span className="text-muted-foreground">
                {t("spending:envelopes.allowNegativeDesc")}
              </span>
            </span>
            <Switch checked={allowNegative} onCheckedChange={setAllowNegative} />
          </label>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("common:cancel")}
          </Button>
          <Button onClick={() => void save()} disabled={!name.trim() || m.busy}>
            {t("common:save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ----------------------------- bill dialog -----------------------------

export function BillDialog({
  open,
  onOpenChange,
  envelopeId,
  bill,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  envelopeId: string;
  bill?: EnvelopeBalance["bills"][number]["bill"];
}) {
  const { t } = useTranslation();
  const m = useEnvelopeMutations();
  const [name, setName] = useState(bill?.name ?? "");
  const [amount, setAmount] = useState(bill ? String(bill.expectedAmount) : "");
  const [nextDue, setNextDue] = useState(bill?.nextDue ?? "");
  const [cycle, setCycle] = useState(bill?.cycle ?? "monthly");
  const [parts, setParts] = useState(bill?.parts ?? 1);
  const [opening, setOpening] = useState("");
  // One charge a month at most, so a cycle holds that many parts (12 shown).
  const maxParts = Math.min(cycleMonths(cycle), 12);

  const save = async () => {
    const input = {
      envelopeId,
      name,
      expectedAmount: num(amount),
      // A date this dialog did not change may be a clamped one (the 31st that
      // February held on the 28th): the stored due day stays.
      dueDay:
        bill?.dueDay != null && nextDue === bill.nextDue
          ? bill.dueDay
          : nextDue
            ? Number(nextDue.slice(8, 10))
            : null,
      cycle,
      nextDue: nextDue || null,
      parts: Math.min(parts, maxParts),
    };
    if (bill) {
      await m.updateBill.mutateAsync({ id: bill.id, input });
    } else {
      const created = (await m.createBill.mutateAsync(input)) as { id: string };
      if (num(opening) !== 0) {
        await m.addEntry.mutateAsync({
          envelopeId,
          billId: created.id,
          entryDate: today(),
          amount: num(opening),
          kind: "adjustment",
          note: t("spending:envelopes.openingBalance"),
        });
      }
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {bill ? t("spending:envelopes.editBill") : t("spending:envelopes.addBill")}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Field label={t("spending:envelopes.name")}>
            <Input value={name} onChange={(ev) => setName(ev.target.value)} autoFocus />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label={t("spending:envelopes.expectedAmount")}>
              <Input
                type="number"
                step="0.01"
                value={amount}
                onChange={(ev) => setAmount(ev.target.value)}
              />
            </Field>
            <Field label={t("spending:envelopes.nextDue")}>
              <Input type="date" value={nextDue} onChange={(ev) => setNextDue(ev.target.value)} />
            </Field>
            <Field label={t("spending:envelopes.cycle")}>
              <ResponsiveSelect
                value={cycle}
                onValueChange={setCycle}
                options={[
                  { value: "monthly", label: t("spending:envelopes.monthly") },
                  { value: "2 months", label: t("spending:envelopes.everyMonths", { count: 2 }) },
                  { value: "3 months", label: t("spending:envelopes.everyMonths", { count: 3 }) },
                  { value: "6 months", label: t("spending:envelopes.everyMonths", { count: 6 }) },
                  { value: "yearly", label: t("spending:envelopes.yearly") },
                  { value: "24 months", label: t("spending:envelopes.everyMonths", { count: 24 }) },
                ]}
              />
            </Field>
          </div>
          {maxParts > 1 && (
            <Field label={t("spending:envelopes.parts")}>
              <ResponsiveSelect
                value={String(Math.min(parts, maxParts))}
                onValueChange={(v) => setParts(Number(v))}
                options={Array.from({ length: maxParts }, (_, i) => ({
                  value: String(i + 1),
                  label:
                    i === 0
                      ? t("spending:envelopes.partsOne")
                      : t("spending:envelopes.partsMany", { count: i + 1 }),
                }))}
              />
            </Field>
          )}
          {!bill && (
            <Field label={t("spending:envelopes.openingBalance")}>
              <Input
                type="number"
                step="0.01"
                value={opening}
                onChange={(ev) => setOpening(ev.target.value)}
                placeholder="0"
              />
            </Field>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("common:cancel")}
          </Button>
          <Button onClick={() => void save()} disabled={!name.trim() || m.busy}>
            {t("common:save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ----------------------------- entry dialog -----------------------------

export function EntryDialog({
  open,
  onOpenChange,
  row,
  billId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: EnvelopeBalance;
  billId: string | null;
}) {
  const { t } = useTranslation();
  const m = useEnvelopeMutations();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [kind, setKind] = useState<"funding" | "adjustment">("funding");
  const [note, setNote] = useState("");
  const [target, setTarget] = useState(billId ?? "");
  const [seenBill, setSeenBill] = useState(billId);
  if (seenBill !== billId) {
    setSeenBill(billId);
    setTarget(billId ?? "");
  }

  const save = async () => {
    await m.addEntry.mutateAsync({
      envelopeId: row.envelope.id,
      billId: target || null,
      entryDate: date,
      amount: num(amount),
      kind,
      note: note || null,
    });
    setAmount("");
    setNote("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t("spending:envelopes.fundOrAdjust")} · {row.envelope.name}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("spending:envelopes.amount")}>
              <Input
                type="number"
                step="0.01"
                value={amount}
                onChange={(ev) => setAmount(ev.target.value)}
                autoFocus
              />
            </Field>
            <Field label={t("spending:envelopes.date")}>
              <Input type="date" value={date} onChange={(ev) => setDate(ev.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("spending:envelopes.kind")}>
              <ResponsiveSelect
                value={kind}
                onValueChange={(v) => setKind(v as "funding" | "adjustment")}
                options={[
                  { value: "funding", label: t("spending:envelopes.kindFunding") },
                  { value: "adjustment", label: t("spending:envelopes.kindAdjustment") },
                ]}
              />
            </Field>
            <Field label={t("spending:envelopes.pot")}>
              <ResponsiveSelect
                value={target}
                onValueChange={setTarget}
                options={[
                  { value: "", label: t("spending:envelopes.envelopeItself") },
                  ...row.bills.map((b) => ({ value: b.bill.id, label: b.bill.name })),
                ]}
              />
            </Field>
          </div>
          <Field label={t("spending:envelopes.note")}>
            <Input value={note} onChange={(ev) => setNote(ev.target.value)} />
          </Field>
          <p className="text-muted-foreground text-2xs">{t("spending:envelopes.entryHint")}</p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("common:cancel")}
          </Button>
          <Button onClick={() => void save()} disabled={num(amount) === 0 || m.busy}>
            {t("common:save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ----------------------------- move dialog -----------------------------

export function MoveDialog({
  open,
  onOpenChange,
  snapshot,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  snapshot: EnvelopeSnapshot | undefined;
}) {
  const { t } = useTranslation();
  const m = useEnvelopeMutations();
  const options = useMemo(() => potOptions(snapshot), [snapshot]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");

  const save = async () => {
    const f = parsePot(from);
    const d = parsePot(to);
    await m.moveMoney.mutateAsync({
      entryDate: date,
      amount: num(amount),
      fromEnvelopeId: f.envelopeId,
      fromBillId: f.billId,
      toEnvelopeId: d.envelopeId,
      toBillId: d.billId,
      note: note || null,
    });
    setAmount("");
    setNote("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("spending:envelopes.moveTitle")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Field label={t("spending:envelopes.from")}>
            <ResponsiveSelect
              value={from}
              onValueChange={setFrom}
              options={options}
              placeholder={t("spending:envelopes.pickPot")}
            />
          </Field>
          <Field label={t("spending:envelopes.to")}>
            <ResponsiveSelect
              value={to}
              onValueChange={setTo}
              options={options}
              placeholder={t("spending:envelopes.pickPot")}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("spending:envelopes.amount")}>
              <Input
                type="number"
                step="0.01"
                min={0}
                value={amount}
                onChange={(ev) => setAmount(ev.target.value)}
              />
            </Field>
            <Field label={t("spending:envelopes.date")}>
              <Input type="date" value={date} onChange={(ev) => setDate(ev.target.value)} />
            </Field>
          </div>
          <Field label={t("spending:envelopes.note")}>
            <Input value={note} onChange={(ev) => setNote(ev.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("common:cancel")}
          </Button>
          <Button
            onClick={() => void save()}
            disabled={!from || !to || from === to || num(amount) <= 0 || m.busy}
          >
            {t("spending:envelopes.move")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ----------------------------- links dialog -----------------------------

export function LinksDialog({
  open,
  onOpenChange,
  row,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: EnvelopeBalance;
}) {
  const { t } = useTranslation();
  const m = useEnvelopeMutations();
  const taxonomy = useTaxonomy(SPENDING_TAXONOMY);
  // Savings categories come last: they send moves to investing accounts to a pot.
  const savings = useTaxonomy(SAVINGS_TAXONOMY);
  const categories = useMemo(() => {
    const bySortOrder = (list: TaxonomyCategory[] = []) =>
      list.slice().sort((a, b) => a.sortOrder - b.sortOrder);
    const cats = [
      ...bySortOrder(taxonomy.data?.categories),
      ...bySortOrder(savings.data?.categories),
    ];
    const byParent = new Map<string | null, TaxonomyCategory[]>();
    for (const c of cats) {
      const key = c.parentId ?? null;
      byParent.set(key, [...(byParent.get(key) ?? []), c]);
    }
    const out: { category: TaxonomyCategory; depth: number }[] = [];
    const walk = (parent: string | null, depth: number) => {
      for (const c of byParent.get(parent) ?? []) {
        out.push({ category: c, depth });
        walk(c.id, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  }, [taxonomy.data?.categories, savings.data?.categories]);

  // categoryId -> "" (envelope) | billId
  const initial = useMemo(() => {
    const map = new Map<string, string>();
    row.linkedCategoryIds.forEach((id) => map.set(id, ""));
    row.bills.forEach((b) => b.linkedCategoryIds.forEach((id) => map.set(id, b.bill.id)));
    return map;
  }, [row]);
  const [links, setLinks] = useState<Map<string, string>>(initial);
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setLinks(initial);
  }

  const save = async () => {
    const out: EnvelopeCategoryLink[] = [...links.entries()].map(([categoryId, billId]) => ({
      categoryId,
      envelopeId: row.envelope.id,
      billId: billId || null,
    }));
    await m.replaceLinks.mutateAsync({ id: row.envelope.id, links: out });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {t("spending:envelopes.linkCategories")} · {row.envelope.name}
          </DialogTitle>
        </DialogHeader>
        <p className="text-muted-foreground text-xs">{t("spending:envelopes.linkHint")}</p>
        <div className="max-h-[60vh] space-y-1 overflow-y-auto pe-1">
          {categories.map(({ category, depth }) => {
            const checked = links.has(category.id);
            return (
              <div
                key={category.id}
                className="flex items-center gap-2 text-xs"
                style={{ paddingInlineStart: depth * 16 }}
              >
                <Checkbox
                  checked={checked}
                  onCheckedChange={(v) =>
                    setLinks((prev) => {
                      const next = new Map(prev);
                      if (v) next.set(category.id, "");
                      else next.delete(category.id);
                      return next;
                    })
                  }
                  id={`link-${category.id}`}
                />
                <label htmlFor={`link-${category.id}`} className="min-w-0 flex-1 truncate">
                  {category.name}
                </label>
                {checked && row.bills.length > 0 && (
                  <ResponsiveSelect
                    value={links.get(category.id) ?? ""}
                    onValueChange={(v) => setLinks((prev) => new Map(prev).set(category.id, v))}
                    options={[
                      { value: "", label: t("spending:envelopes.envelopeItself") },
                      ...row.bills.map((b) => ({ value: b.bill.id, label: b.bill.name })),
                    ]}
                    triggerClassName="h-7 w-40 text-xs"
                  />
                )}
              </div>
            );
          })}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("common:cancel")}
          </Button>
          <Button onClick={() => void save()} disabled={m.busy}>
            {t("common:save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
