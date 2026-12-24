import { useTranslation } from "react-i18next";
import { PrivacyAmount } from "@wealthfolio/ui";
import { cn } from "@/lib/utils";
import { billLastPaid, billShares, cycleMonths } from "../../lib/bill-cycle";
import { round2 } from "../../lib/plan-eval";
import { type BillBalance, type EnvelopeSnapshot } from "../../types/envelopes";
import { CARD } from "./shared";

// ----------------------------- bills -----------------------------

export function BillsTab({ snapshot }: { snapshot: EnvelopeSnapshot }) {
  const { t } = useTranslation();
  const currency = snapshot.currency;
  const rows = snapshot.envelopes
    .flatMap((e) => e.bills.map((b) => ({ b, envelope: e.envelope.name })))
    .map(({ b, envelope }) => ({ b, envelope, ...billShares(b.bill.expectedAmount, b.bill.cycle) }))
    .sort((a, b) => b.annual - a.annual);
  const total = (k: "quincena" | "monthly" | "annual") =>
    round2(rows.reduce((s, r) => s + r[k], 0));
  const num = (v: number, cls?: string) => (
    <td className={cn("px-2 py-1.5 text-end tabular-nums", cls)}>
      <PrivacyAmount value={v} currency={currency} />
    </td>
  );
  const stateText = (b: BillBalance) =>
    b.state === "overdue"
      ? t("spending:envelopes.overdue")
      : b.state === "underfunded"
        ? t("spending:envelopes.underfunded")
        : b.daysLeft === null
          ? ""
          : b.daysLeft === 0
            ? t("spending:envelopes.dueToday")
            : t("spending:envelopes.dueIn", { count: b.daysLeft });
  // The stored cycle is English ("6 months"); the row reads in the user's language.
  const cycleText = (cycle: string) => {
    const months = cycleMonths(cycle);
    return months === 1
      ? t("spending:envelopes.monthly")
      : months === 12
        ? t("spending:envelopes.yearly")
        : t("spending:envelopes.everyMonths", { count: months });
  };
  if (rows.length === 0) {
    return (
      <section className={cn(CARD, "text-muted-foreground p-6 text-center text-xs")}>
        {t("spending:envelopes.noBills")}
      </section>
    );
  }
  return (
    <section className={cn(CARD, "overflow-x-auto")}>
      <div className="divide-border/40 divide-y sm:hidden">
        {rows.map(({ b, envelope, quincena, monthly, annual }) => (
          <div key={b.bill.id} className="px-3 py-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-foreground truncate">{b.bill.name}</div>
                <div className="text-muted-foreground text-2xs">
                  {envelope} · {cycleText(b.bill.cycle)}
                </div>
              </div>
              <div className="shrink-0 text-end">
                <div className="font-medium tabular-nums">
                  <PrivacyAmount value={annual} currency={currency} />
                </div>
                <div className="text-muted-foreground text-2xs tabular-nums">
                  <PrivacyAmount value={quincena} currency={currency} /> ·{" "}
                  <PrivacyAmount value={monthly} currency={currency} />
                </div>
              </div>
            </div>
            <div className="text-2xs mt-1 flex items-center justify-between gap-2">
              <span
                className={cn(
                  b.state === "overdue"
                    ? "text-destructive"
                    : b.state === "ready"
                      ? "text-success"
                      : "text-muted-foreground",
                )}
              >
                {b.bill.nextDue ?? "—"} · {stateText(b)}
                {b.state === "ready" && ` · ${t("spending:envelopes.ready")}`}
              </span>
              <span
                className={cn(
                  "tabular-nums",
                  b.balance < 0 ? "text-destructive" : b.state === "ready" ? "text-success" : "",
                )}
              >
                <PrivacyAmount value={b.balance} currency={currency} />
              </span>
            </div>
          </div>
        ))}
        <div className="flex items-center justify-between px-3 py-2 text-xs font-semibold">
          <span>{t("spending:plan.total")}</span>
          <span className="tabular-nums">
            <PrivacyAmount value={total("annual")} currency={currency} />
          </span>
        </div>
      </div>
      <table className="hidden w-full text-xs sm:table">
        <thead className="text-muted-foreground text-2xs tracking-wide uppercase">
          <tr>
            <th className="px-4 py-2 text-start font-normal">{t("spending:plan.tabBills")}</th>
            <th className="px-2 py-2 text-start font-normal">{t("spending:envelopes.cycle")}</th>
            <th className="px-2 py-2 text-end font-normal">{t("spending:plan.colQuincena")}</th>
            <th className="px-2 py-2 text-end font-normal">{t("spending:plan.colMonthly")}</th>
            <th className="px-2 py-2 text-end font-normal">{t("spending:plan.colAnnual")}</th>
            <th className="px-2 py-2 text-start font-normal">{t("spending:plan.colLastPaid")}</th>
            <th className="px-2 py-2 text-start font-normal">{t("spending:envelopes.nextDue")}</th>
            <th className="px-2 py-2 text-end font-normal">{t("spending:envelopes.balance")}</th>
          </tr>
        </thead>
        <tbody className="divide-border/40 divide-y">
          {rows.map(({ b, envelope, quincena, monthly, annual }) => (
            <tr key={b.bill.id}>
              <td className="px-4 py-1.5">
                <div className="text-foreground">{b.bill.name}</div>
                <div className="text-muted-foreground text-2xs">{envelope}</div>
              </td>
              <td className="text-muted-foreground px-2 py-1.5">{cycleText(b.bill.cycle)}</td>
              {num(quincena)}
              {num(monthly)}
              {num(annual, "font-medium")}
              <td
                className={cn(
                  "text-muted-foreground px-2 py-1.5 tabular-nums",
                  !billLastPaid(b).recorded && "italic",
                )}
                title={
                  billLastPaid(b).date && !billLastPaid(b).recorded
                    ? t("spending:envelopes.savingSinceHint")
                    : undefined
                }
              >
                {billLastPaid(b).date ?? "—"}
              </td>
              <td className="px-2 py-1.5 tabular-nums">
                <div>{b.bill.nextDue ?? "—"}</div>
                <div
                  className={cn(
                    "text-2xs",
                    b.state === "overdue"
                      ? "text-destructive"
                      : b.state === "ready"
                        ? "text-success"
                        : "text-muted-foreground",
                  )}
                >
                  {stateText(b)}
                  {b.state === "ready" && ` · ${t("spending:envelopes.ready")}`}
                </div>
              </td>
              {num(
                b.balance,
                b.balance < 0 ? "text-destructive" : b.state === "ready" ? "text-success" : "",
              )}
            </tr>
          ))}
        </tbody>
        <tfoot className="border-border/60 border-t font-semibold">
          <tr>
            <td className="px-4 py-2" colSpan={2}>
              {t("spending:plan.total")}
            </td>
            {num(total("quincena"))}
            {num(total("monthly"))}
            {num(total("annual"))}
            <td colSpan={3} />
          </tr>
        </tfoot>
      </table>
    </section>
  );
}
