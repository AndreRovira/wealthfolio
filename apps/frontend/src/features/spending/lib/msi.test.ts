import { describe, expect, it } from "vitest";

import type { AlternativeAssetHolding } from "@/lib/types";

import { msiPending } from "./msi";

const holding = (kind: string, marketValue: string, metadata?: Record<string, unknown>) =>
  ({ kind, marketValue, metadata }) as unknown as AlternativeAssetHolding;

describe("msiPending", () => {
  it("counts MSI loans only, not every liability or asset", () => {
    const holdings = [
      holding("liability", "300", { msi: { cardAccountId: "card-1" } }),
      holding("liability", "200", { msi_card_account_id: "card-2" }),
      holding("liability", "900000"), // a mortgage
      holding("property", "5000000", { msi_card_account_id: "card-1" }),
      holding("liability", "-10", { msi_card_account_id: "card-1" }), // overpaid
    ];
    expect(msiPending(holdings)).toBe(500);
    expect(msiPending(holdings, "card-1")).toBe(300);
  });
});
