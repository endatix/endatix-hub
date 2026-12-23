import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import {
  authorization,
  AuthorizationResult,
  Permissions,
} from "@/features/auth/authorization";
import { ApiResult, EndatixApi } from "@/lib/endatix-api";
import { discardDraftAction } from "../discard-draft.action";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/features/auth/authorization", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth/authorization")>()),
  authorization: vi.fn(),
}));
vi.mock("@/features/telemetry", () => ({
  TelemetryLogger: { error: vi.fn(), warn: vi.fn() },
}));
vi.mock("@/lib/endatix-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/endatix-api")>()),
  EndatixApi: vi.fn(),
}));

const drafts = { get: vi.fn(), discard: vi.fn() };
const checkAllPermissions = vi.fn();
const getAuthorizationData = vi.fn();
const actor = (userId: string) =>
  AuthorizationResult.success({ tenantId: "1", userId });
const owner = { formId: "42", scope: JSON.stringify(["1", "7", "42"]) };
const reviewed = {
  version: "8",
  liveTarget: { publishedNumber: 4, liveTargetToken: "c".repeat(64) },
};
const head = {
  version: "9",
  contentHash: "b",
  jsonData: "{}",
  recordsSinceSnapshot: 0,
  hasUnpublishedChanges: false,
};

describe("discarding the draft", () => {
  beforeEach(() => {
    vi.mocked(auth).mockResolvedValue({ accessToken: "token" } as never);
    vi.mocked(authorization).mockResolvedValue({
      checkAllPermissions,
      getAuthorizationData,
    } as never);
    vi.mocked(EndatixApi).mockImplementation(function () {
      return { forms: { drafts } } as never;
    });
    checkAllPermissions.mockResolvedValue(AuthorizationResult.success(true));
    getAuthorizationData.mockResolvedValue(actor("7"));
  });

  it("resets the draft to the live version the author was shown", async () => {
    // Arrange
    drafts.discard.mockResolvedValue(ApiResult.success(head));

    // Act
    const result = await discardDraftAction(owner, reviewed);

    // Assert
    expect(result).toEqual({ kind: "saved", head });
    expect(drafts.discard).toHaveBeenCalledWith("42", reviewed);
    expect(checkAllPermissions).toHaveBeenCalledWith([
      Permissions.Access.Hub,
      Permissions.Forms.Edit,
    ]);
  });

  it("hands back the draft that moved, and reads it when the refusal has none", async () => {
    // Arrange
    drafts.discard.mockResolvedValue(
      ApiResult.preconditionFailed("Stale.", { statusCode: 412 }),
    );
    drafts.get.mockResolvedValue(ApiResult.success(head));

    // Act
    const result = await discardDraftAction(owner, reviewed);

    // Assert
    expect(result).toEqual({ kind: "stale", head });
  });

  it("says that it failed when the draft that moved cannot be read", async () => {
    // Arrange
    drafts.discard.mockResolvedValue(
      ApiResult.preconditionFailed("Stale.", { statusCode: 412 }),
    );
    drafts.get.mockResolvedValue(ApiResult.serverError("Down."));

    // Act
    const result = await discardDraftAction(owner, reviewed);

    // Assert
    expect(result.kind).toBe("error");
  });

  it("does nothing for another account", async () => {
    // Arrange
    getAuthorizationData.mockResolvedValue(actor("8"));

    // Act
    const result = await discardDraftAction(owner, reviewed);

    // Assert
    expect(result.kind).toBe("auth");
    expect(drafts.discard).not.toHaveBeenCalled();
  });

  it("does nothing without the permission to edit", async () => {
    // Arrange
    checkAllPermissions.mockResolvedValue(AuthorizationResult.forbidden());

    // Act
    const result = await discardDraftAction(owner, reviewed);

    // Assert
    expect(result).toEqual({
      kind: "error",
      message: "You don't have permission to edit this form.",
    });
    expect(drafts.discard).not.toHaveBeenCalled();
  });
});
