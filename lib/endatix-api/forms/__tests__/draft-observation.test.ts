import { describe, expect, it } from "vitest";
import { hasBaseline, sameObservation } from "../draft-observation";

const a = "a".repeat(64);
const b = "b".repeat(64);

describe("sameObservation", () => {
  it.each([
    [{ version: "7" }, { version: "7", baselineToken: a }, true],
    [{ version: "7" }, { version: "8" }, false],
    [
      { version: "0", baselineToken: a },
      { version: "0", baselineToken: a },
      true,
    ],
    [
      { version: "0", baselineToken: a },
      { version: "0", baselineToken: b },
      false,
    ],
    [{ version: "0" }, { version: "0" }, false],
  ])("compares %j with %j: %s", (left, right, same) => {
    expect(sameObservation(left, right)).toBe(same);
  });
});

describe("hasBaseline", () => {
  it.each([
    [{ version: "3" }, true],
    [{ version: "0", baselineToken: a }, true],
    [{ version: "0", baselineToken: null }, false],
    [{ version: "0", baselineToken: "A".repeat(64) }, false],
  ])("%j: %s", (observed, expected) => {
    expect(hasBaseline(observed)).toBe(expected);
  });
});
