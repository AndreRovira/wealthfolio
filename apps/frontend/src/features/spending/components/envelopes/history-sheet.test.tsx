import { render, screen } from "@/test/render";
import { expect, it, vi } from "vitest";

import type { EnvelopeBalance, EnvelopeSnapshot } from "../../types/envelopes";
import { HistorySheet } from "./history-sheet";

vi.mock("@/hooks/use-accounts", () => ({
  useAccounts: () => ({ accounts: [{ id: "card", name: "DidiCard" }] }),
}));
vi.mock("../../hooks/use-envelopes", () => ({
  useEnvelopeMutations: () => ({ deleteEntry: { mutate: vi.fn() } }),
  useEnvelopeEntries: () => ({
    data: [
      {
        id: "entry",
        envelopeId: "inv",
        billId: null,
        entryDate: "2026-12-15",
        amount: 500,
        kind: "funding",
        note: "Quincena",
      },
    ],
    isError: false,
    refetch: vi.fn(),
  }),
  useEnvelopeFlows: () => ({
    data: [
      {
        activityId: "buy",
        accountId: "card",
        envelopeId: "inv",
        billId: null,
        date: "2026-12-10",
        amount: -300,
        activityType: "WITHDRAWAL",
        description: null,
        notes: "Broker",
      },
      {
        activityId: "cashback",
        accountId: "card",
        envelopeId: "inv",
        billId: null,
        date: "2026-12-24",
        amount: 414.7,
        activityType: "CREDIT",
        description: "Cashback Didi Card",
        notes: null,
      },
    ],
    isError: false,
    refetch: vi.fn(),
  }),
}));

it("lists the activities that moved the envelope among its ledger entries, newest first", () => {
  const row = {
    envelope: { id: "inv", name: "Investment" },
    funded: 500,
    spent: -114.7,
    balance: 614.7,
    bills: [],
  } as unknown as EnvelopeBalance;
  render(
    <HistorySheet
      open
      onOpenChange={vi.fn()}
      row={row}
      snapshot={{ currency: "MXN" } as EnvelopeSnapshot}
    />,
  );

  const page = document.body.textContent ?? "";
  const order = ["Cashback Didi Card", "Quincena", "Broker"].map((text) => page.indexOf(text));
  expect(order.every((at) => at >= 0)).toBe(true);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(screen.getByText("Returned")).toBeInTheDocument();
  expect(screen.getAllByText(/DidiCard/)).toHaveLength(2);
  // Only the ledger entry can be deleted from here.
  expect(screen.getAllByRole("button", { name: /delete/i })).toHaveLength(1);
});
