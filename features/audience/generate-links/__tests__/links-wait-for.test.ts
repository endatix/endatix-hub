import { describe, expect, it } from "vitest";
import { linksWaitFor } from "../links-wait-for";

const PUBLISHED = "2026-12-20T10:00:00Z";

describe("linksWaitFor", () => {
  it.each([
    { isEnabled: true, publishedAt: PUBLISHED, waits: undefined },
    // An API that does not send the date.
    { isEnabled: true, publishedAt: undefined, waits: undefined },
    { isEnabled: false, publishedAt: PUBLISHED, waits: "open" },
    { isEnabled: true, publishedAt: null, waits: "publish" },
    { isEnabled: false, publishedAt: null, waits: "publishAndOpen" },
  ])(
    "is $waits for a form with isEnabled $isEnabled, published at $publishedAt",
    ({ waits, ...form }) => {
      // Act & Assert
      expect(linksWaitFor(form)).toBe(waits);
    },
  );
});
