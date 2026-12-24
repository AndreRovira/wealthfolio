import { billShares } from "../../lib/bill-cycle";
import { type PlanBasis, type PlanBlock } from "../../lib/plan-eval";
import { type EnvelopeSnapshot } from "../../types/envelopes";

export const CARD = "bg-card border-border/60 rounded-xl border shadow-sm";
export const NO_ENVELOPE = "none";
export const BLOCKS: PlanBlock[] = ["gross", "net", "base"];
export const SAVINGS_BLOCKS: PlanBlock[] = ["savings"];
export const BASES: PlanBasis[] = ["quincena", "monthly", "annual"];
/** One chart colour per block, so the three income tables and savings read apart at a glance. */
export const BLOCK_COLOR: Record<PlanBlock, string> = {
  gross: "var(--chart-1)",
  net: "var(--chart-2)",
  base: "var(--chart-3)",
  savings: "var(--success)",
};

export const newId = () => Math.random().toString(36).slice(2, 10);
export const slug = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

/**
 * Live figures savings formulas can read: `bill.<name>` and `envelope.<name>`
 * per quincena (a bill's share, an envelope's scheduled funding) and
 * `liquidity.income` per month.
 */
export function planExternals(snapshot: EnvelopeSnapshot | undefined, liquidityIncome: number) {
  const out: Record<string, number> = { "liquidity.income": liquidityIncome };
  for (const e of snapshot?.envelopes ?? []) {
    out[`envelope.${slug(e.envelope.name)}`] = e.periodTarget;
    for (const b of e.bills) {
      out[`bill.${slug(b.bill.name)}`] = billShares(b.bill.expectedAmount, b.bill.cycle).quincena;
    }
  }
  return out;
}

export interface LiquidRow {
  id: string;
  name: string;
  balance: number;
  rate?: number;
}
