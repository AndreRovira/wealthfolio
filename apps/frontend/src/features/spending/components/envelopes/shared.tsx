import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Label,
} from "@wealthfolio/ui";
import { type EnvelopeSnapshot } from "../../types/envelopes";

export const SPENDING_TAXONOMY = "spending_categories";
export const SAVINGS_TAXONOMY = "savings_categories";
export const INCOME_TAXONOMY = "income_sources";
export const CARD = "bg-card border-border/60 rounded-xl border shadow-sm";
/** Hex, because <input type="color"> cannot hold a CSS variable. */
export const DEFAULT_COLOR = "#2A573F";

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "<envelopeId>|<billId>" so one select covers envelopes and their bills. */
export function potKey(envelopeId: string, billId?: string | null) {
  return `${envelopeId}|${billId ?? ""}`;
}
export function parsePot(key: string): { envelopeId: string; billId: string | null } {
  const [envelopeId, billId] = key.split("|");
  return { envelopeId, billId: billId || null };
}
export function potOptions(snapshot: EnvelopeSnapshot | undefined) {
  const out: { value: string; label: string }[] = [];
  for (const row of snapshot?.envelopes ?? []) {
    out.push({ value: potKey(row.envelope.id), label: row.envelope.name });
    for (const b of row.bills) {
      out.push({
        value: potKey(row.envelope.id, b.bill.id),
        label: `${row.envelope.name} · ${b.bill.name}`,
      });
    }
  }
  return out;
}
export function potLabel(
  snapshot: EnvelopeSnapshot | undefined,
  envelopeId: string,
  billId: string | null,
) {
  const row = snapshot?.envelopes.find((e) => e.envelope.id === envelopeId);
  if (!row) return envelopeId;
  const bill = billId ? row.bills.find((b) => b.bill.id === billId)?.bill.name : null;
  return bill ? `${row.envelope.name} · ${bill}` : row.envelope.name;
}

// ----------------------------- small form bits -----------------------------

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}

export interface Doomed {
  name: string;
  run: () => void;
}

/** Asks before a delete; nothing here can be undone. */
export function ConfirmDelete({ doomed, onClose }: { doomed: Doomed | null; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <AlertDialog open={doomed !== null} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("spending:envelopes.deleteTitle", { name: doomed?.name ?? "" })}
          </AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common:cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={() => doomed?.run()}>{t("common:delete")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function num(v: string) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}
