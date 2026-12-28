import { beforeEach, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import {
  authorization,
  AuthorizationResult,
  Permissions,
} from "@/features/auth/authorization";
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
const checkAllPermissions = vi.fn();
const owner = { formId: "42", scope: '["1","7","42"]' };
const report: FormCheckReport = {
  draftVersion: "3",
  contentHash: "a".repeat(64),
  outcome: "pass",
  findings: [],
};

beforeEach(() => {
  checks.mockReset();
  checkAllPermissions
    .mockReset()
    .mockResolvedValue(AuthorizationResult.success(true));
  vi.mocked(auth).mockResolvedValue({ accessToken: "token" } as never);
  vi.mocked(authorization).mockResolvedValue({
    checkAllPermissions,
    getAuthorizationData: async () =>
      AuthorizationResult.success({ tenantId: "1", userId: "7" }),
  } as never);
  vi.mocked(EndatixApi).mockImplementation(function () {
    return { forms: { drafts: { checks } } } as never;
  });
});

it("returns the draft check report once the editor holds Hub access and form edit", async () => {
  // Arrange
  checks.mockResolvedValue(ApiResult.success(report));

  // Act
  const result = await checkDraftAction(owner);

  // Assert
  expect(checkAllPermissions).toHaveBeenCalledWith([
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
  const result = await checkDraftAction(owner);

  // Assert
  expect(result.kind).toBe(Kind.Error);
});

it("answers instead of redirecting when the user lacks form edit", async () => {
  // Arrange
  checkAllPermissions.mockResolvedValue(AuthorizationResult.forbidden("No."));

  // Act
  const result = await checkDraftAction(owner);

  // Assert
  expect(result).toMatchObject({
    kind: Kind.Error,
    message: "You don't have permission to edit this form.",
  });
  expect(checks).not.toHaveBeenCalled();
});
