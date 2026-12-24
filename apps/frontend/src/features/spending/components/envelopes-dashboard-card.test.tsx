import { expect, it } from "vitest";

import { barScale } from "./envelopes-dashboard-card";

it("scales bars to the money held, or to an overdraft larger than it", () => {
  expect(barScale([300, 100, -50])).toBe(400);
  expect(barScale([100, -250])).toBe(250);
  expect(barScale([0, 0])).toBe(0);
  expect(barScale([])).toBe(0);
});
