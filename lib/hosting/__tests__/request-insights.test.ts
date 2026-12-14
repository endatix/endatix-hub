import { describe, expect, it } from "vitest";
import {
  PHASE_ANALYZE,
  PHASE_DEVELOPMENT_SERVER,
  PHASE_PRODUCTION_BUILD,
  PHASE_PRODUCTION_SERVER,
} from "next/constants";
import { resolveRequestInsights } from "../request-insights";

describe("resolveRequestInsights", () => {
  it("turns Request Insights on for next dev", () => {
    expect(resolveRequestInsights(PHASE_DEVELOPMENT_SERVER)).toEqual({
      requestInsights: true,
    });
  });

  it.each([PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER, PHASE_ANALYZE])(
    "leaves the Next.js default for %s",
    (phase) => {
      expect(resolveRequestInsights(phase)).toEqual({});
    },
  );
});
