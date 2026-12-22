import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import {
  authorization,
  AuthorizationErrorType,
  AuthorizationResult,
  Permissions,
} from "@/features/auth/authorization";
import { ApiResult, EndatixApi } from "@/lib/endatix-api";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { formPublishFlag } from "@/lib/feature-flags/form-publish";
import { Kind } from "@/lib/result";
import type { DraftWrite } from "@/lib/survey-features/draft-autosave/controller";
import { editorScope } from "../draft-access.server";
import { readDraftHeadAction } from "../read-draft-head.action";
import { saveDraftAction } from "../save-draft.action";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/features/auth/authorization", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth/authorization")>()),
  authorization: vi.fn(),
}));
vi.mock("@/features/telemetry", () => ({
  TelemetryLogger: { error: vi.fn(), warn: vi.fn() },
}));
vi.mock("@/lib/feature-flags/form-publish", () => ({
  formPublishFlag: vi.fn(),
}));
vi.mock("@/lib/endatix-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/endatix-api")>()),
  EndatixApi: vi.fn(),
}));

const drafts = { get: vi.fn(), append: vi.fn(), replace: vi.fn() };
const checkAllPermissions = vi.fn();
const editor = { tenantId: "1", userId: "7" };
const scope = editorScope(editor, "42");
const head: FormDraft = {
  version: "9",
  contentHash: "b".repeat(64),
  jsonData: '{"title":"Mine","pages":[]}',
  recordsSinceSnapshot: 4,
  hasUnpublishedChanges: true,
};
const batch = {
  saveNo: 3,
  clientSessionId: "tab",
  records: [{ seq: 1 }],
  jsonData: head.jsonData,
  contentHash: "c",
};
const autosave: DraftWrite = { version: "8", jsonData: head.jsonData, batch };
const whole: DraftWrite = { version: "8", jsonData: head.jsonData };
const stale = (draft?: FormDraft) =>
  ApiResult.preconditionFailed("Stale.", {
    statusCode: 412,
    payload: { draft },
  });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(formPublishFlag).mockResolvedValue(true);
  vi.mocked(auth).mockResolvedValue({ accessToken: "token" } as never);
  checkAllPermissions.mockResolvedValue(AuthorizationResult.success());
  vi.mocked(authorization).mockResolvedValue({
    checkAllPermissions,
    getAuthorizationData: async () => AuthorizationResult.success(editor),
  } as never);
  vi.mocked(EndatixApi).mockImplementation(function () {
    return { forms: { drafts } } as never;
  });
});

describe("who may write", () => {
  it.each([
    ["there is no session", null],
    [
      "the session could not be refreshed",
      { accessToken: "token", error: "RefreshTokenError" },
    ],
  ])(
    "asks for sign-in when %s, without calling the API",
    async (_, session) => {
      // Arrange
      vi.mocked(auth).mockResolvedValue(session as never);

      // Act
      const reply = await saveDraftAction("42", scope, autosave);

      // Assert
      expect(reply.kind).toBe("auth");
      expect(EndatixApi).not.toHaveBeenCalled();
    },
  );

  it("asks for sign-in when the token expired during the permission check", async () => {
    // Arrange
    checkAllPermissions.mockResolvedValue(
      AuthorizationResult.error({
        type: AuthorizationErrorType.InvalidTokenError,
      }),
    );

    // Act & Assert
    expect((await saveDraftAction("42", scope, autosave)).kind).toBe("auth");
  });

  it("refuses an editor without form edit", async () => {
    // Arrange
    checkAllPermissions.mockResolvedValue(
      AuthorizationResult.forbidden("No access."),
    );

    // Act
    const reply = await saveDraftAction("42", scope, autosave);

    // Assert
    expect(checkAllPermissions).toHaveBeenCalledWith([
      Permissions.Access.Hub,
      Permissions.Forms.Edit,
    ]);
    expect(reply).toEqual({ kind: "error", message: "No access." });
    expect(EndatixApi).not.toHaveBeenCalled();
  });

  it.each([
    ["another user", editorScope({ ...editor, userId: "8" }, "42")],
    ["another tenant", editorScope({ ...editor, tenantId: "2" }, "42")],
    ["another form", editorScope(editor, "43")],
  ])("refuses edits kept for %s", async (_, other) => {
    expect((await saveDraftAction("42", other, autosave)).kind).toBe("auth");
    expect((await readDraftHeadAction("42", other)).kind).toBe(Kind.Error);
    expect(EndatixApi).not.toHaveBeenCalled();
  });

  it("saves nothing once autosave is turned off, and says what to do", async () => {
    // Arrange
    vi.mocked(formPublishFlag).mockResolvedValue(false);

    // Act
    const reply = await saveDraftAction("42", scope, autosave);

    // Assert
    expect(reply).toEqual({
      kind: "error",
      message:
        "Autosave was turned off. Download your changes, then reload the designer.",
    });
    expect(EndatixApi).not.toHaveBeenCalled();
  });
});

describe("what a save answers", () => {
  it("passes on the acknowledgement of an autosave without reading the draft back", async () => {
    // Arrange
    const acknowledgement = {
      version: "9",
      contentHash: "b",
      saveNo: 3,
      recordsSinceSnapshot: 5,
    };
    drafts.append.mockResolvedValue(ApiResult.success(acknowledgement));

    // Act
    const reply = await saveDraftAction("42", scope, autosave);

    // Assert
    expect(drafts.append).toHaveBeenCalledWith(
      "42",
      { version: "8", baselineToken: undefined },
      batch,
    );
    expect(reply).toEqual({ kind: "acknowledged", acknowledgement });
    expect(drafts.get).not.toHaveBeenCalled();
  });

  it("does not accept the acknowledgement of another save", async () => {
    // Arrange
    drafts.append.mockResolvedValue(
      ApiResult.success({
        version: "9",
        contentHash: "b",
        saveNo: 2,
        recordsSinceSnapshot: 5,
      }),
    );

    // Act & Assert
    expect((await saveDraftAction("42", scope, autosave)).kind).toBe("error");
  });

  it("replaces the whole survey when the edit has no journal", async () => {
    // Arrange
    drafts.replace.mockResolvedValue(ApiResult.success(head));

    // Act
    const reply = await saveDraftAction("42", scope, whole);

    // Assert
    expect(drafts.replace).toHaveBeenCalledWith(
      "42",
      { version: "8", baselineToken: undefined },
      head.jsonData,
    );
    expect(reply).toEqual({ kind: "saved", head });
  });

  it("adopts the draft's version when a refused save had already landed", async () => {
    // Arrange: the same survey with its keys in another order.
    const landed = { ...head, jsonData: '{"pages":[],"title":"Mine"}' };
    drafts.append.mockResolvedValue(stale(landed));

    // Act & Assert
    expect(await saveDraftAction("42", scope, autosave)).toEqual({
      kind: "saved",
      head: landed,
    });
  });

  it("stays a conflict when one value differs", async () => {
    // Arrange
    const theirs = { ...head, jsonData: '{"title":"mine","pages":[]}' };
    drafts.append.mockResolvedValue(stale(theirs));

    // Act & Assert
    expect(await saveDraftAction("42", scope, autosave)).toEqual({
      kind: "stale",
      head: theirs,
    });
  });

  it("reads the draft when the refusal does not carry it", async () => {
    // Arrange
    const theirs = { ...head, jsonData: "{}" };
    drafts.append.mockResolvedValue(stale());
    drafts.get.mockResolvedValue(ApiResult.success(theirs));

    // Act & Assert
    expect(await saveDraftAction("42", scope, autosave)).toEqual({
      kind: "stale",
      head: theirs,
    });
  });

  it("is an error, not a conflict, when the current draft cannot be read", async () => {
    // Arrange
    drafts.append.mockResolvedValue(stale());
    drafts.get.mockResolvedValue(ApiResult.serverError("Busy."));

    // Act & Assert
    expect(await saveDraftAction("42", scope, autosave)).toEqual({
      kind: "error",
      message: "Busy.",
    });
  });

  it.each([
    [
      "rejected",
      ApiResult.validationError("Bad survey.", undefined, { statusCode: 400 }),
    ],
    ["error", ApiResult.validationError("Missing or invalid draft baseline.")],
    ["auth", ApiResult.authError("Expired.")],
    ["offline", ApiResult.networkError("No route.")],
    ["error", ApiResult.serverError("Busy.")],
  ])("maps an API failure to %s", async (kind, refused) => {
    // Arrange
    drafts.append.mockResolvedValue(refused);

    // Act & Assert
    expect((await saveDraftAction("42", scope, autosave)).kind).toBe(kind);
  });
});

it("reads the current draft for the editor who opened it", async () => {
  // Arrange
  drafts.get.mockResolvedValue(ApiResult.success(head));

  // Act & Assert
  expect(await readDraftHeadAction("42", scope)).toEqual({
    kind: Kind.Success,
    value: head,
  });
});
