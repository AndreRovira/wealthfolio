import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Checkbox, Icons, Input, PrivacyAmount, ResponsiveSelect } from "@wealthfolio/ui";
import { cn } from "@/lib/utils";
import { type IncomePlanDocument } from "../../adapters/income-plan";
import {
  evaluatePlan,
  liquidityYield,
  round2,
  sumQuincena,
  type EvaluatedLine,
  type PlanBasis,
  type PlanBlock,
  type PlanLine,
} from "../../lib/plan-eval";
import {
  CARD,
  BLOCKS,
  SAVINGS_BLOCKS,
  BASES,
  BLOCK_COLOR,
  newId,
  slug,
  type LiquidRow,
} from "./shared";

// ----------------------------- income -----------------------------

/**
 * Editor for the plan's blocks. `savings` shows the SAVINGS block with its rate
 * against net prorated and the liquidity accounts instead of the income blocks.
 */
export function IncomeEditor({
  doc,
  saved,
  savings,
  dirty,
  saving,
  external,
  liquid,
  currency,
  onChange,
  onSave,
}: {
  doc: IncomePlanDocument;
  saved: IncomePlanDocument;
  savings: boolean;
  dirty: boolean;
  saving: boolean;
  external: Record<string, number>;
  liquid: LiquidRow[];
  currency: string;
  onChange: (fn: (d: IncomePlanDocument) => IncomePlanDocument) => void;
  onSave: () => void;
}) {
  const { t } = useTranslation();
  const rows = useMemo(() => evaluatePlan(doc, external), [doc, external]);
  // Rows keep the saved plan's order, largest first: sorting by the amount being
  // typed would move the row under the keyboard. Lines not saved yet go last.
  const rank = useMemo(
    () => new Map(evaluatePlan(saved, external).map((r) => [r.line.id, r.value?.annual ?? -1])),
    [saved, external],
  );
  const hasErrors = rows.some((r) => r.error);
  const netTotal = sumQuincena(rows.filter((r) => r.line.block === "net"));
  const update = onChange;
  const setLine = (id: string, patch: Partial<PlanLine>) =>
    update((d) => ({
      ...d,
      lines: d.lines.map((l) =>
        l.id !== id
          ? l
          : {
              ...l,
              ...patch,
              // A saved line keeps its key: formulas and rule lines point at it.
              ...(patch.name !== undefined && !rank.has(id)
                ? { key: slug(patch.name) || l.key }
                : {}),
            },
      ),
    }));
  const addLine = (block: PlanBlock) =>
    update((d) => ({
      ...d,
      lines: [
        ...d.lines,
        {
          id: newId(),
          block,
          key: `line_${d.lines.length + 1}`,
          name: "",
          basis: "monthly",
          amount: 0,
          formula: null,
          inPaycheck: false,
          sortOrder: d.lines.length,
        },
      ],
    }));
  const removeLine = (id: string) =>
    update((d) => ({ ...d, lines: d.lines.filter((l) => l.id !== id) }));

  const grossByKey = new Map(
    rows.filter((r) => r.line.block === "gross").map((r) => [r.line.key, r.value?.monthly ?? null]),
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-2">
        {hasErrors ? (
          <span className="text-destructive text-xs">{t("spending:plan.fixErrors")}</span>
        ) : (
          dirty && (
            <span className="text-muted-foreground text-xs">{t("spending:plan.unsaved")}</span>
          )
        )}
        {/* A line in error would save as zero and pull the paycheck split with it. */}
        <Button size="sm" onClick={onSave} disabled={!dirty || saving || hasErrors}>
          <Icons.Check className="me-1.5 h-3.5 w-3.5" />
          {t("common:save")}
        </Button>
      </div>
      {(savings ? SAVINGS_BLOCKS : BLOCKS).map((block) => {
        const blockRows = rows
          .filter((r) => r.line.block === block)
          .sort((a, b) => (rank.get(b.line.id) ?? -2) - (rank.get(a.line.id) ?? -2));
        const total = sumQuincena(blockRows);
        const totalMonthly = round2(blockRows.reduce((s, r) => s + (r.value?.monthly ?? 0), 0));
        const totalAnnual = round2(blockRows.reduce((s, r) => s + (r.value?.annual ?? 0), 0));
        return (
          <section key={block} className={cn(CARD, "overflow-x-auto")}>
            <div className="flex items-center justify-between px-4 pt-3">
              <h3 className="text-foreground flex items-center gap-2 text-sm font-semibold">
                <span
                  className="h-3.5 w-1 rounded-full"
                  style={{ backgroundColor: BLOCK_COLOR[block] }}
                />
                {t(`spending:plan.block_${block}`)}
              </h3>
              <Button variant="ghost" size="sm" onClick={() => addLine(block)}>
                <Icons.Plus className="me-1 h-3.5 w-3.5" />
                {t("spending:plan.addLine")}
              </Button>
            </div>
            <div className="space-y-2 px-3 pb-3 sm:hidden">
              {blockRows.map((r) => (
                <LineCard
                  key={r.line.id}
                  row={r}
                  block={block}
                  currency={currency}
                  gross={block === "net" ? (grossByKey.get(r.line.key) ?? null) : null}
                  onChange={(patch) => setLine(r.line.id, patch)}
                  onRemove={() => removeLine(r.line.id)}
                />
              ))}
              <div className="flex items-center justify-between px-1 pt-1 text-xs font-semibold">
                <span>{t("spending:plan.total")}</span>
                <span className="tabular-nums">
                  <PrivacyAmount value={total} currency={currency} /> ·{" "}
                  <PrivacyAmount value={totalAnnual} currency={currency} />
                </span>
              </div>
              {savings && netTotal > 0 && (
                <div className="flex items-center justify-between px-1 text-xs font-semibold">
                  <span>{t("spending:plan.savingsRate")}</span>
                  <span className="tabular-nums">{((total / netTotal) * 100).toFixed(2)}%</span>
                </div>
              )}
            </div>
            <table className="hidden w-full text-xs sm:table">
              <thead className="text-muted-foreground text-2xs tracking-wide uppercase">
                <tr>
                  <th className="px-4 py-2 text-start font-normal">{t("spending:plan.colName")}</th>
                  <th className="px-2 py-2 text-start font-normal">
                    {t("spending:plan.colBasis")}
                  </th>
                  <th className="px-2 py-2 text-start font-normal">
                    {t("spending:plan.colAmountOrFormula")}
                  </th>
                  <th className="px-2 py-2 text-end font-normal">
                    {t("spending:plan.colQuincena")}
                  </th>
                  <th className="px-2 py-2 text-end font-normal">
                    {t("spending:plan.colMonthly")}
                  </th>
                  <th className="px-2 py-2 text-end font-normal">{t("spending:plan.colAnnual")}</th>
                  {block === "net" && (
                    <th className="px-2 py-2 text-end font-normal">
                      {t("spending:plan.colWithheld")}
                    </th>
                  )}
                  {block === "base" && (
                    <th className="px-2 py-2 text-center font-normal">
                      {t("spending:plan.colPaycheck")}
                    </th>
                  )}
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody className="divide-border/40 divide-y">
                {blockRows.map((r) => (
                  <LineRow
                    key={r.line.id}
                    row={r}
                    block={block}
                    currency={currency}
                    gross={block === "net" ? (grossByKey.get(r.line.key) ?? null) : null}
                    onChange={(patch) => setLine(r.line.id, patch)}
                    onRemove={() => removeLine(r.line.id)}
                  />
                ))}
              </tbody>
              <tfoot className="border-border/60 border-t font-semibold">
                <tr>
                  <td className="px-4 py-2" colSpan={3}>
                    {t("spending:plan.total")}
                  </td>
                  <td className="px-2 py-2 text-end tabular-nums">
                    <PrivacyAmount value={total} currency={currency} />
                  </td>
                  <td className="px-2 py-2 text-end tabular-nums">
                    <PrivacyAmount value={totalMonthly} currency={currency} />
                  </td>
                  <td className="px-2 py-2 text-end tabular-nums">
                    <PrivacyAmount value={totalAnnual} currency={currency} />
                  </td>
                  <td colSpan={2} />
                </tr>
                {savings && netTotal > 0 && (
                  <tr>
                    <td className="px-4 pb-2" colSpan={4}>
                      {t("spending:plan.savingsRate")}
                    </td>
                    <td className="px-2 pb-2 text-end tabular-nums">
                      {((total / netTotal) * 100).toFixed(2)}%
                    </td>
                    <td colSpan={3} />
                  </tr>
                )}
              </tfoot>
            </table>
          </section>
        );
      })}
      {savings ? (
        <LiquidityCard
          rows={liquid}
          currency={currency}
          onRate={(id, rate) =>
            update((d) => {
              const next = { ...d.liquidity?.rates };
              if (rate === null) delete next[id];
              else next[id] = rate;
              return { ...d, liquidity: { rates: next } };
            })
          }
        />
      ) : (
        <ConstantsEditor doc={doc} onChange={(constants) => update((d) => ({ ...d, constants }))} />
      )}
      <p className="text-muted-foreground text-2xs">
        {t(savings ? "spending:plan.savingsHelp" : "spending:plan.formulaHelp")}
      </p>
    </div>
  );
}

export function LineRow({
  row,
  block,
  currency,
  gross,
  onChange,
  onRemove,
}: {
  row: EvaluatedLine;
  block: PlanBlock;
  currency: string;
  gross: number | null;
  onChange: (patch: Partial<PlanLine>) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const { line, value, error } = row;
  const isFormula = line.formula !== null;
  const withheld = gross !== null && value ? round2(gross - value.monthly) : null;
  const cell = (v: number | undefined) => (
    <td className="px-2 py-1.5 text-end tabular-nums">
      {v === undefined ? (
        <span className="text-destructive">—</span>
      ) : (
        <PrivacyAmount value={v} currency={currency} />
      )}
    </td>
  );
  return (
    <tr className={cn(error && "bg-destructive/5")}>
      <td className="px-4 py-1.5">
        <Input
          value={line.name}
          placeholder={t("spending:plan.colName")}
          className="h-7 text-xs"
          onChange={(e) => {
            onChange({ name: e.target.value });
          }}
        />
        <div className="text-muted-foreground text-2xs mt-0.5 font-mono">
          {line.block}.{line.key}
        </div>
      </td>
      <td className="px-2 py-1.5">
        <ResponsiveSelect
          value={line.basis}
          onValueChange={(v) => onChange({ basis: v as PlanBasis })}
          options={BASES.map((b) => ({ value: b, label: t(`spending:plan.basis_${b}`) }))}
          triggerClassName="h-7 text-xs"
        />
      </td>
      <td className="px-2 py-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground text-2xs font-mono"
            title={t("spending:plan.toggleFormula")}
            onClick={() =>
              onChange(
                isFormula
                  ? { formula: null, amount: value?.raw ?? 0 }
                  : { formula: String(line.amount ?? 0), amount: null },
              )
            }
          >
            {isFormula ? "fx" : "#"}
          </button>
          {isFormula ? (
            <Input
              value={line.formula ?? ""}
              className="h-7 font-mono text-xs"
              onChange={(e) => onChange({ formula: e.target.value })}
            />
          ) : (
            <Input
              type="number"
              step="0.01"
              value={line.amount ?? ""}
              className="h-7 text-end text-xs tabular-nums"
              onChange={(e) =>
                onChange({ amount: e.target.value === "" ? null : Number(e.target.value) })
              }
            />
          )}
        </div>
        {error && <div className="text-destructive text-2xs mt-0.5">{error}</div>}
      </td>
      {cell(value?.quincena)}
      {cell(value?.monthly)}
      {cell(value?.annual)}
      {block === "net" && (
        <td className="text-muted-foreground px-2 py-1.5 text-end tabular-nums">
          {withheld !== null && gross ? (
            <>
              <PrivacyAmount value={withheld} currency={currency} />
              <span className="ms-1">({((withheld / gross) * 100).toFixed(1)}%)</span>
            </>
          ) : (
            ""
          )}
        </td>
      )}
      {block === "base" && (
        <td className="px-2 py-1.5 text-center">
          <Checkbox
            checked={line.inPaycheck}
            onCheckedChange={(v) => onChange({ inPaycheck: Boolean(v) })}
            aria-label={t("spending:plan.colPaycheck")}
          />
        </td>
      )}
      <td className="px-2 py-1.5 text-end">
        <button
          type="button"
          className="text-muted-foreground hover:text-destructive"
          onClick={onRemove}
          aria-label={t("common:delete")}
        >
          <Icons.Trash className="h-3.5 w-3.5" />
        </button>
      </td>
    </tr>
  );
}

export type LineProps = Parameters<typeof LineRow>[0];

/** Mobile layout of a plan line: one row to read, opened into the editor on tap. */
export function LineCard(props: LineProps) {
  const { line, value, error } = props.row;
  // A plan is read far more often than edited; a new line opens ready to fill in.
  const [open, setOpen] = useState(line.name === "");
  if (open) return <LineCardEditor {...props} onCollapse={() => setOpen(false)} />;
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className={cn(
        "border-border/40 flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-start text-xs",
        error && "bg-destructive/5",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="text-foreground block truncate">{line.name || "—"}</span>
        <span
          className={cn(
            "block truncate font-mono text-2xs",
            error ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {error ?? `${line.block}.${line.key}`}
        </span>
      </span>
      {value && (
        <span className="shrink-0 text-end tabular-nums">
          <span className="text-foreground block font-medium">
            <PrivacyAmount value={value.annual} currency={props.currency} />
          </span>
          <span className="text-muted-foreground text-2xs block">
            <PrivacyAmount value={value.quincena} currency={props.currency} /> ·{" "}
            <PrivacyAmount value={value.monthly} currency={props.currency} />
          </span>
        </span>
      )}
      <Icons.ChevronDown className="text-muted-foreground h-3.5 w-3.5 shrink-0" />
    </button>
  );
}

export function LineCardEditor({
  row,
  block,
  currency,
  gross,
  onChange,
  onRemove,
  onCollapse,
}: LineProps & { onCollapse: () => void }) {
  const { t } = useTranslation();
  const { line, value, error } = row;
  const isFormula = line.formula !== null;
  const withheld = gross !== null && value ? round2(gross - value.monthly) : null;
  const fig = (label: string, v: number | undefined) => (
    <div className="min-w-0">
      <div className="text-muted-foreground text-2xs uppercase">{label}</div>
      <div className="truncate tabular-nums">
        {v === undefined ? "—" : <PrivacyAmount value={v} currency={currency} />}
      </div>
    </div>
  );
  return (
    <div
      className={cn("border-border/40 rounded-lg border p-2 text-xs", error && "bg-destructive/5")}
    >
      <div className="flex items-center gap-2">
        <Input
          value={line.name}
          placeholder={t("spending:plan.colName")}
          className="h-8 flex-1 text-xs"
          onChange={(e) => {
            onChange({ name: e.target.value });
          }}
        />
        <ResponsiveSelect
          value={line.basis}
          onValueChange={(v) => onChange({ basis: v as PlanBasis })}
          options={BASES.map((b) => ({ value: b, label: t(`spending:plan.basis_${b}`) }))}
          triggerClassName="h-8 w-28 text-xs"
        />
        <button
          type="button"
          className="text-muted-foreground hover:text-destructive p-1.5"
          onClick={onRemove}
          aria-label={t("common:delete")}
        >
          <Icons.Trash className="h-4 w-4" />
        </button>
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground p-1.5"
          onClick={onCollapse}
          aria-label={t("common:close")}
        >
          <Icons.ChevronUp className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-1.5 flex items-center gap-1.5">
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground text-2xs w-6 font-mono"
          title={t("spending:plan.toggleFormula")}
          onClick={() =>
            onChange(
              isFormula
                ? { formula: null, amount: value?.raw ?? 0 }
                : { formula: String(line.amount ?? 0), amount: null },
            )
          }
        >
          {isFormula ? "fx" : "#"}
        </button>
        {isFormula ? (
          <Input
            value={line.formula ?? ""}
            className="h-8 flex-1 font-mono text-xs"
            onChange={(e) => onChange({ formula: e.target.value })}
          />
        ) : (
          <Input
            type="number"
            step="0.01"
            inputMode="decimal"
            value={line.amount ?? ""}
            className="h-8 flex-1 text-end text-xs tabular-nums"
            onChange={(e) =>
              onChange({ amount: e.target.value === "" ? null : Number(e.target.value) })
            }
          />
        )}
        {block === "base" && (
          <label className="text-muted-foreground text-2xs flex items-center gap-1">
            <Checkbox
              checked={line.inPaycheck}
              onCheckedChange={(v) => onChange({ inPaycheck: Boolean(v) })}
            />
            {t("spending:plan.colPaycheck")}
          </label>
        )}
      </div>
      {error && <div className="text-destructive text-2xs mt-1">{error}</div>}
      <div className="mt-1.5 grid grid-cols-3 gap-2">
        {fig(t("spending:plan.colQuincena"), value?.quincena)}
        {fig(t("spending:plan.colMonthly"), value?.monthly)}
        {fig(t("spending:plan.colAnnual"), value?.annual)}
      </div>
      {block === "net" && withheld !== null && gross ? (
        <div className="text-muted-foreground text-2xs mt-1">
          {t("spending:plan.colWithheld")}: <PrivacyAmount value={withheld} currency={currency} /> (
          {((withheld / gross) * 100).toFixed(1)}%)
        </div>
      ) : null}
      <div className="text-muted-foreground text-2xs mt-1 font-mono">
        {line.block}.{line.key}
      </div>
    </div>
  );
}

/** The spreadsheet's LIQUIDITY block: what each liquid account earns a month. */
export function LiquidityCard({
  rows,
  currency,
  onRate,
}: {
  rows: LiquidRow[];
  currency: string;
  onRate: (id: string, rate: number | null) => void;
}) {
  const { t } = useTranslation();
  const totals = liquidityYield(rows);
  const sorted = [...rows].sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || b.balance - a.balance);
  return (
    <section className={cn(CARD, "overflow-x-auto")}>
      <h3 className="text-foreground px-4 pt-3 text-sm font-semibold">
        {t("spending:plan.liquidityTitle")}
      </h3>
      <table className="w-full text-xs">
        <thead className="text-muted-foreground text-2xs tracking-wide uppercase">
          <tr>
            <th className="px-4 py-2 text-start font-normal">{t("spending:plan.colAccount")}</th>
            <th className="hidden px-2 py-2 text-end font-normal sm:table-cell">
              {t("spending:plan.colBalance")}
            </th>
            <th className="px-2 py-2 text-end font-normal">{t("spending:plan.colRate")}</th>
            <th className="px-4 py-2 text-end font-normal">
              {t("spending:plan.colMonthlyIncome")}
            </th>
          </tr>
        </thead>
        <tbody className="divide-border/40 divide-y">
          {sorted.map((r) => (
            <tr key={r.id} className={cn(r.rate == null && "text-muted-foreground")}>
              <td className="px-4 py-1.5">
                {r.name}
                <span className="text-muted-foreground text-2xs block tabular-nums sm:hidden">
                  <PrivacyAmount value={r.balance} currency={currency} />
                </span>
              </td>
              <td className="hidden px-2 py-1.5 text-end tabular-nums sm:table-cell">
                <PrivacyAmount value={r.balance} currency={currency} />
              </td>
              <td className="px-2 py-1.5">
                <div className="flex items-center justify-end gap-1">
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={r.rate ?? ""}
                    placeholder="—"
                    aria-label={`${t("spending:plan.colRate")} ${r.name}`}
                    className="h-7 w-16 text-end text-xs tabular-nums"
                    onChange={(e) =>
                      onRate(r.id, e.target.value === "" ? null : Number(e.target.value))
                    }
                  />
                  %
                </div>
              </td>
              <td className="px-4 py-1.5 text-end tabular-nums">
                {r.rate == null ? (
                  "—"
                ) : (
                  <PrivacyAmount value={(r.balance * r.rate) / 1200} currency={currency} />
                )}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-border/60 border-t font-semibold">
          <tr>
            <td className="px-4 py-2">
              {t("spending:plan.total")}
              <span className="text-2xs block font-normal tabular-nums sm:hidden">
                <PrivacyAmount value={totals.total} currency={currency} />
              </span>
            </td>
            <td className="hidden px-2 py-2 text-end tabular-nums sm:table-cell">
              <PrivacyAmount value={totals.total} currency={currency} />
            </td>
            <td className="px-2 py-2 text-end tabular-nums">{totals.rate.toFixed(2)}%</td>
            <td className="px-4 py-2 text-end tabular-nums">
              <PrivacyAmount value={totals.income} currency={currency} />
            </td>
          </tr>
        </tfoot>
      </table>
      <p className="text-muted-foreground text-2xs px-4 pb-3">{t("spending:plan.liquidityHint")}</p>
    </section>
  );
}

export function ConstantsEditor({
  doc,
  onChange,
}: {
  doc: IncomePlanDocument;
  onChange: (constants: IncomePlanDocument["constants"]) => void;
}) {
  const { t } = useTranslation();
  const set = (i: number, patch: Partial<IncomePlanDocument["constants"][number]>) =>
    onChange(doc.constants.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <section className={cn(CARD, "p-4")}>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-foreground text-sm font-semibold">{t("spending:plan.constants")}</h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onChange([...doc.constants, { key: "uma.daily", value: 0, label: "" }])}
        >
          <Icons.Plus className="me-1 h-3.5 w-3.5" />
          {t("spending:plan.addLine")}
        </Button>
      </div>
      <div className="space-y-1.5">
        {doc.constants.map((c, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <Input
              value={c.key}
              className="h-7 w-36 font-mono text-xs sm:w-44"
              onChange={(e) => set(i, { key: e.target.value.trim() })}
            />
            <Input
              type="number"
              step="0.01"
              value={c.value}
              className="h-7 w-24 text-end text-xs tabular-nums sm:w-32"
              onChange={(e) => set(i, { value: Number(e.target.value) })}
            />
            <Input
              value={c.label}
              placeholder={t("spending:plan.constantLabel")}
              className="h-7 min-w-32 flex-1 text-xs"
              onChange={(e) => set(i, { label: e.target.value })}
            />
            <button
              type="button"
              className="text-muted-foreground hover:text-destructive"
              onClick={() => onChange(doc.constants.filter((_, j) => j !== i))}
              aria-label={t("common:delete")}
            >
              <Icons.Trash className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
