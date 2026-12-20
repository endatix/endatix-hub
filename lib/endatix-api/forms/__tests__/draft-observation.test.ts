import { describe, expect, it } from "vitest";
import { sameObservation } from "../draft-observation";

const token = (digit: string) => digit.repeat(64);

describe("sameObservation", () => {
  it("matches a persisted draft by its Version alone", () => {
    expect(
      sameObservation({ version: "7" }, { version: "7", baselineToken: null }),
    ).toBe(true);
    expect(sameObservation({ version: "7" }, { version: "8" })).toBe(false);
  });

  it("matches a version-zero draft only by the same issued baseline", () => {
    const seen = { version: "0", baselineToken: token("a") };
    expect(sameObservation(seen, { ...seen })).toBe(true);
    expect(
      sameObservation(seen, { version: "0", baselineToken: token("b") }),
    ).toBe(false);
  });

  it("never matches a version-zero draft without a baseline", () => {
    const missing = { version: "0", baselineToken: null };
    expect(sameObservation(missing, { ...missing })).toBe(false);
  });
});
