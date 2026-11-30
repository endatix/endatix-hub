import { expect, it } from "vitest";
import { redactLinkTokens } from "@/features/analytics/posthog/client/redact-link-tokens";
import { redactReviewPaths } from "@/features/telemetry/infrastructure/redact-review-paths";

it.each(["/oauth/consent/fixture", "/api/oauth/interactions/fixture/decision", "/device", "/api/oauth/resume/fixture"])(
  "keeps %s out of captured locations, including nested sign-in returns", path => {
    // Act & Assert
    for (const text of [path, `/signin?returnUrl=${encodeURIComponent(encodeURIComponent(path))}`]) {
      expect(redactLinkTokens(text)).toBe("[redacted]");
      expect(redactReviewPaths(text)).toBe("[redacted]");
    }
  });
