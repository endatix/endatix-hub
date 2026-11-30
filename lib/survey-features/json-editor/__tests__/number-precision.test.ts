import { expect, it } from "vitest";
import { losesNumberPrecision } from "../number-precision";

it.each(["9007199254740993", "-9007199254740993", "0.10000000000000001", "1e-1000", "1e1000"])(
  "recognizes a lossy JSON number: %s", literal => {
    expect(losesNumberPrecision(`{"choices":[${literal}]}`)).toBe(true);
  },
);

it.each(["9007199254740992", '"9007199254740993"', "1.000", "2.300e-1", "-0.0000", "-12000.00e-2"])(
  "allows exact numeric values and quoted identifiers: %s", literal => {
    expect(losesNumberPrecision(`{"choices":[${literal}]}`)).toBe(false);
  },
);
