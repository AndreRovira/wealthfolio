import { render, screen } from "@/test/render";
import type { Account } from "@/lib/types";
import { describe, expect, it, vi } from "vitest";
import { CardMsiPending } from "./card-msi-pending";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const { holdings } = vi.hoisted(() => ({ holdings: { current: [] as unknown[] } }));
vi.mock("@/hooks/use-alternative-assets", () => ({
  useAlternativeHoldings: () => ({ data: holdings.current }),
}));
vi.mock("@/hooks/use-valuation-history", () => ({
  // Balances owed are negative.
  useValuationHistory: () => ({ valuationHistory: [{ totalValue: "-2873" }] }),
}));

const loan = (id: string, value: string, metadata: Record<string, unknown>) => ({
  id,
  kind: "liability",
  marketValue: value,
  metadata,
});

const renderLine = () =>
  render(
    <CardMsiPending account={{ id: "card-1", currency: "MXN" } as Account} dateRange={undefined} />,
  );

describe("CardMsiPending", () => {
  it("adds the card's MSI, flat and nested, to the balance owed", () => {
    holdings.current = [
      loan("a", "329.99", { msi_card_account_id: "card-1" }),
      loan("b", "100", { msi: { cardAccountId: "card-1" } }),
      loan("c", "999", { msi_card_account_id: "card-2" }),
      loan("d", "5000", {}),
    ];
    renderLine();
    expect(screen.getByText("account:msi_pending").parentElement).toHaveTextContent("429.99");
    expect(screen.getByText("account:total_with_msi").parentElement).toHaveTextContent("3,302.99");
  });

  it("shows no MSI line for a card without MSI", () => {
    holdings.current = [loan("c", "999", { msi_card_account_id: "card-2" })];
    renderLine();
    expect(screen.queryByText("account:msi_pending")).not.toBeInTheDocument();
  });
});
