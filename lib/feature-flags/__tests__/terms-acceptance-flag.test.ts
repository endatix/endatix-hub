import { beforeEach, describe, expect, it, vi } from "vitest";

const { values } = vi.hoisted(() => ({
  values: {} as Record<string, boolean>,
}));

vi.mock("../utils", () => ({
  flag:
    ({ key }: { key: string }) =>
    async () =>
      values[key] ?? false,
}));

import { termsAcceptanceEnabled } from "../flags";

describe("termsAcceptanceEnabled", () => {
  beforeEach(() => {
    for (const key of Object.keys(values)) delete values[key];
  });

  it.each([
    [false, false, false],
    [true, false, false],
    [false, true, false],
    [true, true, true],
  ])(
    "saas-management %s and terms-acceptance %s is %s",
    async (saas, terms, expected) => {
      values["saas-management"] = saas;
      values["terms-acceptance"] = terms;

      await expect(termsAcceptanceEnabled()).resolves.toBe(expected);
    },
  );
});
