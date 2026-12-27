import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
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
const checkPermission = vi.fn();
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
      checkPermission,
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

  it("answers that it does not know when the API takes too long", async () => {
    // Arrange
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    drafts.discard.mockReturnValue(new Promise(() => {}));
    const answered = vi.fn();
    void discardDraftAction(owner, reviewed).then(answered);

    // Act
    await vi.advanceTimersByTimeAsync(44_000);
    expect(answered).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);

    // Assert
    expect(answered).toHaveBeenCalledWith({
      kind: "offline",
      message: expect.stringContaining("did not answer"),
    });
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

  it.each([
    [
      "someone who may publish",
      AuthorizationResult.success(true),
      "This form is being published, so these changes can still go live. Try again once that has ended.",
    ],
    [
      "someone who may not, and cannot see it end",
      AuthorizationResult.forbidden(),
      "This form is being published, so nothing was discarded. Try again later.",
    ],
  ])(
    "says to %s that the form is being published",
    async (_, mayPublish, message) => {
      // Arrange
      checkPermission.mockResolvedValue(mayPublish);
      drafts.discard.mockResolvedValue(
        ApiResult.conflictError(
          "In progress.",
          { statusCode: 409, existingId: "77" },
          "publication_in_progress",
        ),
      );

      // Act
      const result = await discardDraftAction(owner, reviewed);

      // Assert
      expect(result).toEqual({ kind: "error", message });
      expect(checkPermission).toHaveBeenCalledWith(Permissions.Forms.Publish);
    },
  );

  it("says to try again when the draft is busy: the API then discarded nothing", async () => {
    // Arrange
    drafts.discard.mockResolvedValue(
      ApiResult.serverError(
        "Busy.",
        { statusCode: 503, retryAfter: 1 },
        "draft_busy",
      ),
    );

    // Act
    const result = await discardDraftAction(owner, reviewed);

    // Assert
    expect(result).toEqual({
      kind: "error",
      message: "The draft is busy, so nothing was discarded. Try again.",
    });
  });

  it.each([undefined, "publication_unconfirmed"])(
    "does not say that nothing was discarded after a 503 with the code %s",
    async (code) => {
      // Arrange
      drafts.discard.mockResolvedValue(
        ApiResult.serverError("Down.", { statusCode: 503 }, code),
      );

      // Act
      const result = await discardDraftAction(owner, reviewed);

      // Assert
      expect(result.kind).toBe("offline");
    },
  );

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
