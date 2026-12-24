import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useAutoTradeFees } from "./trade-fees";

describe("useAutoTradeFees", () => {
  const meta = JSON.stringify({ tradeFees: { feePercent: 0.25, taxPercent: 16 } });
  const formOf = (values: Record<string, unknown>) => ({
    getValues: (name: string) => values[name],
    setValue: (name: string, value: unknown) => {
      values[name] = value;
    },
  });
  const fill = (values: Record<string, unknown>, gross: number) => {
    const form = formOf(values);
    const hook = renderHook(
      ({ gross }: { gross: number }) => useAutoTradeFees(form, { meta, gross, enabled: true }),
      { initialProps: { gross: 0 } },
    );
    hook.rerender({ gross });
    return values;
  };

  it("follows the traded value until a fee is typed by hand", () => {
    expect(fill({}, 4805.39)).toMatchObject({ fee: 12.01, tax: 1.93 });
    const values: Record<string, unknown> = { fee: 5 };
    expect(fill(values, 4805.39)).toMatchObject({ fee: 5, tax: 1.93 });
  });

  it("leaves a total alone once it is broken down into charge lines", () => {
    const values = fill({ feeLines: [{ amount: 3 }] }, 4805.39);
    expect(values.fee).toBeUndefined();
    expect(values.tax).toBe(1.93);
  });
});
