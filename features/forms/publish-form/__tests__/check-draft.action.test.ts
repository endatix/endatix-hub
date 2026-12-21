import { beforeEach, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import { authorization } from "@/features/auth/authorization";
import { ApiResult, EndatixApi } from "@/lib/endatix-api";
import type { FormCheckReport } from "@/lib/endatix-api/forms/draft-types";
import { Kind } from "@/lib/result";
import { checkDraftAction } from "../check-draft.action";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/features/auth/authorization", () => ({ authorization: vi.fn() }));
vi.mock("@/features/telemetry", () => ({ TelemetryLogger: { error: vi.fn() } }));
vi.mock("@/lib/endatix-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/endatix-api")>()),
  EndatixApi: vi.fn(),
}));

const checks = vi.fn();
const requireHubAccess = vi.fn().mockResolvedValue(undefined);
const report: FormCheckReport = {
  draftVersion: "3", contentHash: "a".repeat(64), outcome: "pass", findings: [],
};

beforeEach(() => {
  checks.mockReset();
  vi.mocked(auth).mockResolvedValue({ accessToken: "token" } as never);
  vi.mocked(authorization).mockResolvedValue({ requireHubAccess } as never);
  vi.mocked(EndatixApi).mockImplementation(function () {
    return { forms: { drafts: { checks } } } as never;
  });
});

it("returns the draft check report after the Hub access check", async () => {
  // Arrange
  checks.mockResolvedValue(ApiResult.success(report));

  // Act
  const result = await checkDraftAction("42");

  // Assert
  expect(requireHubAccess).toHaveBeenCalled();
  expect(checks).toHaveBeenCalledWith("42");
  expect(result).toEqual({ kind: Kind.Success, value: report });
});

it("returns an error when the API refuses the check", async () => {
  // Arrange
  checks.mockResolvedValue(ApiResult.validationError("Invalid form ID."));

  // Act
  const result = await checkDraftAction("42");

  // Assert
  expect(result.kind).toBe(Kind.Error);
});
