import { expect, it } from "vitest";

import { HoldingType } from "@/lib/constants";
import type { Holding } from "@/lib/types";

import { losingPositions } from "./losing-positions-card";

const holding = (id: string, totalReturn: number | null, extra: Partial<Holding> = {}) =>
  ({
    id,
    holdingType: HoldingType.SECURITY,
    quantity: 1,
    totalReturn: totalReturn === null ? null : { local: totalReturn, base: totalReturn },
    returnBasis: { local: 1000, base: 1000 },
    ...extra,
  }) as Holding;

it("lists only losing investment positions, the largest loss first", () => {
  const rows = losingPositions([
    holding("small-loss", -10),
    holding("gain", 50),
    holding("big-loss", -300),
    holding("unknown", null),
    holding("cash", -500, { holdingType: HoldingType.CASH }),
    holding("flat", 0),
  ]);
  expect(rows.map((row) => row.holding.id)).toEqual(["big-loss", "small-loss"]);
  expect(rows[0].percent).toBeCloseTo(-0.3);
});
