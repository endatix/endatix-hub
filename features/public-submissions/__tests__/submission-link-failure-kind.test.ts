import { getSubmissionLinkFailureKind } from "@/features/public-submissions/submission-link-failure-kind";
import { describe, expect, it } from "vitest";

describe("getSubmissionLinkFailureKind", () => {
  it.each([
    ["expired token", { message: "Token expired", errorCode: "token_expired" }],
    [
      "tampered token",
      { message: "Invalid access token", errorCode: "invalid_access_token" },
    ],
    ["tampered token without a code", { message: "Invalid access token" }],
  ])("gives a %s the same page", (_name, failure) => {
    expect(getSubmissionLinkFailureKind(failure)).toBe("expired");
  });

  it("keeps a permission failure on the forbidden page", () => {
    expect(
      getSubmissionLinkFailureKind({
        message: "Invalid permission: edit.",
        errorCode: "invalid_permission",
      }),
    ).toBe("forbidden");
  });

  it("falls back to not found", () => {
    expect(
      getSubmissionLinkFailureKind({ message: "Submission not found" }),
    ).toBe("notFound");
  });
});
