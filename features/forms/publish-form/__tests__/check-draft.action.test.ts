import { beforeEach, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import { ApiResult, EndatixApi } from "@/lib/endatix-api";
import type { FormCheckReport } from "@/lib/endatix-api/forms/draft-types";
import { Kind } from "@/lib/result";
import { checkDraftAction } from "../check-draft.action";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/features/auth/authorization", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth/authorization")>()),
  authorization: vi.fn(),
}));
vi.mock("@/features/telemetry", () => ({
  TelemetryLogger: { error: vi.fn() },
}));
vi.mock("@/lib/endatix-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/endatix-api")>()),
  EndatixApi: vi.fn(),
}));

const checks = vi.fn();
const requireAllPermissions = vi.fn();
const report: FormCheckReport = {
  draftVersion: "3",
  contentHash: "a".repeat(64),
  outcome: "pass",
  findings: [],
};

beforeEach(() => {
  checks.mockReset();
  requireAllPermissions.mockReset().mockResolvedValue(undefined);
  vi.mocked(auth).mockResolvedValue({ accessToken: "token" } as never);
  vi.mocked(authorization).mockResolvedValue({
    requireAllPermissions,
  } as never);
  vi.mocked(EndatixApi).mockImplementation(function () {
    return { forms: { drafts: { checks } } } as never;
  });
});

it("returns the draft check report once the editor holds Hub access and form edit", async () => {
  // Arrange
  checks.mockResolvedValue(ApiResult.success(report));

  // Act
  const result = await checkDraftAction("42");

  // Assert
  expect(requireAllPermissions).toHaveBeenCalledWith([
    Permissions.Access.Hub,
    Permissions.Forms.Edit,
  ]);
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

it("stops before the API when the user lacks form edit", async () => {
  // Arrange
  requireAllPermissions.mockRejectedValue(new Error("NEXT_REDIRECT"));

  // Act
  const result = checkDraftAction("42");

  // Assert
  await expect(result).rejects.toThrow("NEXT_REDIRECT");
  expect(checks).not.toHaveBeenCalled();
});
