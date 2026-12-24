import { describe, expect, it } from "vitest";

import { billLastPaid } from "./bill-cycle";
import { evaluatePlan, liquidityYield, resolvePlan, round2, type IncomePlan } from "./plan-eval";

const plan: IncomePlan = {
  constants: [{ key: "uma.monthly", value: 3519.3, label: "UMA monthly" }],
  lines: [
    {
      id: "1",
      block: "gross",
      key: "salary_vt",
      name: "Salary VT",
      basis: "monthly",
      amount: 100000,
      formula: null,
      inPaycheck: false,
      sortOrder: 0,
    },
    {
      id: "2",
      block: "net",
      key: "salary_vt",
      name: "Salary VT",
      basis: "monthly",
      amount: null,
      formula: "gross.salary_vt - gross.salary_vt * 2.5%",
      inPaycheck: false,
      sortOrder: 0,
    },
    {
      id: "3",
      block: "gross",
      key: "sunday",
      name: "Sunday",
      basis: "monthly",
      amount: 561.35,
      formula: null,
      inPaycheck: false,
      sortOrder: 1,
    },
    {
      id: "4",
      block: "net",
      key: "sunday",
      name: "Sunday",
      basis: "monthly",
      amount: null,
      formula: "floor(uma.monthly + (gross.sunday - uma.monthly) * 0.7, 1)",
      inPaycheck: false,
      sortOrder: 1,
    },
    {
      id: "5",
      block: "base",
      key: "salary_vt",
      name: "Salary VT",
      basis: "quincena",
      amount: null,
      formula: "net.salary_vt / 2",
      inPaycheck: true,
      sortOrder: 0,
    },
    {
      id: "6",
      block: "net",
      key: "loop",
      name: "Loop",
      basis: "monthly",
      amount: null,
      formula: "net.loop + 1",
      inPaycheck: false,
      sortOrder: 9,
    },
    {
      id: "7",
      block: "net",
      key: "bad",
      name: "Bad",
      basis: "monthly",
      amount: null,
      formula: "gross.nope * 2",
      inPaycheck: false,
      sortOrder: 9,
    },
  ],
};

describe("round2", () => {
  it("rounds half a cent away from zero, binary floats included", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(-1.005)).toBe(-1.01);
    expect(round2(8.345)).toBe(8.35);
    expect(round2(1.004)).toBe(1);
    expect(round2(-0.005)).toBe(-0.01);
  });
});

describe("evaluatePlan", () => {
  const rows = evaluatePlan(plan);
  const by = (k: string) => rows.find((r) => `${r.line.block}.${r.line.key}` === k)!;

  it("derives quincena, monthly and annual", () => {
    expect(by("net.salary_vt").value).toEqual({
      raw: 97500,
      quincena: 48750,
      monthly: 97500,
      annual: 1170000,
    });
  });
  it("keeps prorated precision but rounds net base to cents", () => {
    const p: IncomePlan = {
      constants: [],
      lines: [
        {
          id: "a",
          block: "gross",
          key: "x",
          name: "x",
          basis: "annual",
          amount: 67361.4,
          formula: null,
          inPaycheck: false,
          sortOrder: 0,
        },
        {
          id: "b",
          block: "base",
          key: "x",
          name: "x",
          basis: "annual",
          amount: 67361.4,
          formula: null,
          inPaycheck: true,
          sortOrder: 0,
        },
      ],
    };
    const out = evaluatePlan(p);
    expect(out[0].value?.annual).toBeCloseTo(67361.4, 6);
    expect(out[0].value?.quincena).toBeCloseTo(2806.725, 6);
    expect(out[1].value?.quincena).toBe(2806.73);
    expect(out[1].value?.annual).toBeCloseTo(67361.52, 6);
  });
  it("supports constants and floor like the spreadsheet", () => {
    // 3519.3 + (561.35 - 3519.3) * 0.7 = 1448.735 -> floor to 1 decimal
    expect(by("net.sunday").value?.raw).toBeCloseTo(1448.7, 5);
  });
  it("references other lines in their own basis", () => {
    expect(by("base.salary_vt").value?.quincena).toBe(48750);
  });
  it("flags cycles and unknown references", () => {
    expect(by("net.loop").error).toMatch(/cycle/);
    expect(by("net.bad").error).toMatch(/unknown gross.nope/);
  });
  it("resolves quincena values and the expected paycheck for the server", () => {
    const resolved = resolvePlan(plan);
    // Monthly line reaches the server per quincena, in cents.
    expect(resolved["gross.sunday"]).toBe(280.68);
    expect(resolved["base.salary_vt"]).toBe(48750);
    // Only net-base lines flagged as part of the deposit.
    expect(resolved["paycheck.expected"]).toBe(48750);
    // A line that fails to evaluate is left out, not sent as zero.
    expect("net.bad" in resolved).toBe(false);
  });
});

describe("savings", () => {
  it("reads live figures passed from outside the plan", () => {
    const p: IncomePlan = {
      constants: [],
      lines: [
        {
          id: "a",
          block: "savings",
          key: "allianz",
          name: "Allianz",
          basis: "quincena",
          amount: null,
          formula: "bill.allianz",
          inPaycheck: false,
          sortOrder: 0,
        },
        {
          id: "b",
          block: "savings",
          key: "liquidity",
          name: "Liquidity",
          basis: "monthly",
          amount: null,
          formula: "liquidity.income",
          inPaycheck: false,
          sortOrder: 1,
        },
      ],
    };
    const out = evaluatePlan(p, { "bill.allianz": 3350, "liquidity.income": 4703.7575 });
    expect(out[0].value?.monthly).toBe(6700);
    expect(out[1].value?.monthly).toBeCloseTo(4703.7575, 6);
    // Without the live figure the line reports the missing name.
    expect(evaluatePlan(p)[0].error).toMatch(/unknown bill.allianz/);
  });
  it("weights the liquidity rate by balance, skipping unrated accounts", () => {
    // The spreadsheet's LIQUIDITY block.
    const y = liquidityYield([
      { balance: 25000, rate: 15 },
      { balance: 25000, rate: 15 },
      { balance: 25000, rate: 15 },
      { balance: 23288.79, rate: 15 },
      { balance: 10000, rate: 15 },
      { balance: 4422.15, rate: 15 },
      { balance: 182046.27, rate: 13 },
      { balance: 30000, rate: 13 },
      { balance: 119724.34, rate: 10 },
      { balance: 26065.19 },
    ]);
    expect(y.total).toBe(444481.55);
    expect(y.income).toBeCloseTo(4703.76, 2);
    expect(y.rate).toBeCloseTo(12.7, 2);
  });
});

describe("billLastPaid", () => {
  const bill = (lastPayment: string | null, nextDue: string | null, cycle: string) => ({
    lastPayment,
    bill: { nextDue, cycle },
  });
  it("prefers the recorded payment", () => {
    expect(billLastPaid(bill("2026-11-09", "2026-12-09", "monthly"))).toEqual({
      date: "2026-11-09",
      recorded: true,
    });
  });
  it("falls back to the start of the saving period, one cycle before the next due date", () => {
    expect(billLastPaid(bill(null, "2026-12-09", "monthly")).date).toBe("2026-11-09");
    expect(billLastPaid(bill(null, "2027-08-17", "yearly")).date).toBe("2026-08-17");
    expect(billLastPaid(bill(null, "2027-03-31", "6 months"))).toEqual({
      date: "2026-09-30",
      recorded: false,
    });
    expect(billLastPaid(bill(null, null, "monthly")).date).toBeNull();
  });

  it("flags two lines under one key and resolves live figures the editor shows", () => {
    const line = (id: string, key: string, formula: string | null, amount: number | null) => ({
      id,
      block: "savings" as const,
      key,
      name: key,
      basis: "quincena" as const,
      amount,
      formula,
      inPaycheck: false,
      sortOrder: 0,
    });
    const dupes = evaluatePlan({
      lines: [line("a", "x", null, 1), line("b", "x", null, 2)],
      constants: [],
    });
    expect(dupes.map((r) => r.error)).toEqual(["duplicate savings.x", "duplicate savings.x"]);

    const plan = { lines: [line("a", "rent", "bill.rent", null)], constants: [] };
    expect(resolvePlan(plan)["savings.rent"]).toBeUndefined();
    expect(resolvePlan(plan, { "bill.rent": 50 })["savings.rent"]).toBe(50);
  });
});
