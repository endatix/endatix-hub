import { beforeEach, describe, expect, it, vi } from "vitest";
import { findRunningPublication } from "../../publish-form/running-publication.server";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import {
  authorization,
  AuthorizationErrorType,
  AuthorizationResult,
  Permissions,
} from "@/features/auth/authorization";
import {
  readPublicationAction,
  startPublicationAction,
} from "@/features/forms/publish-form/publication.action";
import { ApiResult, EndatixApi } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import { localUserId } from "../designer-access.server";
import { discardDraftAction } from "../../discard-draft/discard-draft.action";
import { readDraftAction } from "../read-draft.action";
import { saveDraftAction } from "../save-draft.action";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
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

const drafts = {
  get: vi.fn(),
  replace: vi.fn(),
  append: vi.fn(),
  discard: vi.fn(),
};
const publications = { start: vi.fn(), get: vi.fn(), running: vi.fn() };
const checkAllPermissions = vi.fn();
const getAuthorizationData = vi.fn();
const actor = (tenantId: string, userId: string) =>
  AuthorizationResult.success({ tenantId, userId });
const owner = { formId: "42", scope: JSON.stringify(["1", "7", "42"]) };
const observed = { version: "8" };
const whole = (jsonData = "{}") => ({ ...observed, jsonData });
const head = {
  version: "9",
  contentHash: "b",
  jsonData: '{"title":"Theirs"}',
  recordsSinceSnapshot: 0,
  hasUnpublishedChanges: true,
};
const run = { id: "77", draftVersion: "8", status: "queued" };
const stale = ApiResult.preconditionFailed("Stale.", {
  statusCode: 412,
  payload: { draft: head },
});
const unavailable = (code: string, retryAfter?: number) =>
  ApiResult.serverError("Busy.", { statusCode: 503, retryAfter }, code);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(auth).mockResolvedValue({ accessToken: "token" } as never);
  checkAllPermissions.mockResolvedValue(AuthorizationResult.success());
  getAuthorizationData.mockResolvedValue(actor("1", "7"));
  vi.mocked(authorization).mockResolvedValue({
    checkAllPermissions,
    getAuthorizationData,
  } as never);
  vi.mocked(EndatixApi).mockImplementation(function () {
    return { forms: { drafts, publications } } as never;
  });
});

it("answers a save the API leaves without an answer, so the next one can be sent", async ({
  onTestFinished,
}) => {
  // Arrange
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  drafts.replace.mockReturnValue(new Promise(() => {}));
  const answered = vi.fn();
  void saveDraftAction(owner, whole()).then(answered);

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

const start = () => startPublicationAction(owner, observed, []);
const read = () => readPublicationAction(owner, "77");
const reviewed = {
  ...observed,
  liveTarget: { publishedNumber: 4, liveTargetToken: "c".repeat(64) },
};
const discard = () => discardDraftAction(owner, reviewed);

describe("who may call", () => {
  const save = () => saveDraftAction(owner, whole());

  it.each([
    ["save", save, Permissions.Forms.Edit, "edit", "error"],
    ["publish", start, Permissions.Forms.Publish, "publish", "failed"],
    [
      "follow a publication",
      read,
      Permissions.Forms.Publish,
      "publish",
      "failed",
    ],
  ])(
    "refuses to %s without the permission",
    async (_, act, grant, verb, kind) => {
      // Arrange
      checkAllPermissions.mockResolvedValue(
        AuthorizationResult.forbidden("No."),
      );

      // Act
      const reply = await act();

      // Assert
      expect(checkAllPermissions).toHaveBeenCalledWith([
        Permissions.Access.Hub,
        grant,
      ]);
      expect(reply).toEqual({
        kind,
        message: `You don't have permission to ${verb} this form.`,
      });
      expect(EndatixApi).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["the session is gone", null],
    [
      "it could not be refreshed",
      { accessToken: "t", error: "RefreshTokenError" },
    ],
  ])("answers instead of redirecting when %s", async (_, session) => {
    // Arrange
    vi.mocked(auth).mockResolvedValue(session as never);

    // Act & Assert
    expect(await save()).toEqual({
      kind: "auth",
      message: expect.stringContaining("signed out"),
    });
    expect(Result.isError(await readDraftAction(owner))).toBe(true);
    expect(EndatixApi).not.toHaveBeenCalled();
  });

  it("answers signed out when the token expires during the check", async () => {
    // Arrange
    checkAllPermissions.mockResolvedValue(
      AuthorizationResult.error({
        type: AuthorizationErrorType.InvalidTokenError,
      }),
    );

    // Act & Assert
    expect(await save()).toEqual({
      kind: "auth",
      message: expect.stringContaining("signed out"),
    });
  });
});

describe("a tab that outlives its account", () => {
  it.each([
    ["another user", "1", "8"],
    ["another tenant", "2", "7"],
  ])("does not save or read for %s", async (_, tenantId, userId) => {
    // Arrange
    getAuthorizationData.mockResolvedValue(actor(tenantId, userId));

    // Act & Assert
    expect(await saveDraftAction(owner, whole())).toEqual({
      kind: "auth",
      message: expect.stringContaining("another account"),
    });
    expect(Result.isError(await readDraftAction(owner))).toBe(true);
    expect(EndatixApi).not.toHaveBeenCalled();
  });

  it.each([
    ["publish as another user", start, actor("1", "8")],
    ["publish as a user of another organization", start, actor("2", "7")],
    ["follow a publication as another user", read, actor("1", "8")],
    [
      "follow a publication as a user of another organization",
      read,
      actor("2", "7"),
    ],
  ])("asks for the account that opened the form to %s", async (_, act, now) => {
    // Arrange
    getAuthorizationData.mockResolvedValue(now);
    publications.start.mockResolvedValue(ApiResult.success(run));
    publications.get.mockResolvedValue(ApiResult.success(run));

    // Act
    const reply = await act();

    // Assert
    expect(reply).toEqual({
      kind: "failed",
      needsSignIn: true,
      message:
        "You are signed in to another account. Sign in to the one that opened this form to publish it.",
    });
    expect(publications.start).not.toHaveBeenCalled();
    expect(publications.get).not.toHaveBeenCalled();
  });

  it.each([
    ["another user", actor("1", "8")],
    ["a user of another organization", actor("2", "7")],
  ])(
    "asks for the account that opened the form to discard as %s",
    async (_, now) => {
      // Arrange
      getAuthorizationData.mockResolvedValue(now);

      // Act
      const reply = await discard();

      // Assert
      expect(reply).toEqual({
        kind: "auth",
        message:
          "You are signed in to another account. Sign in to the one that opened this form to discard its changes.",
      });
      expect(EndatixApi).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["save", () => saveDraftAction(owner, whole()), "auth"],
    ["discard", discard, "auth"],
    ["publish", start, "failed"],
    ["follow a publication", read, "failed"],
  ])(
    "names the other account first when it may not %s either",
    async (_, act, kind) => {
      // Arrange
      getAuthorizationData.mockResolvedValue(actor("1", "8"));
      checkAllPermissions.mockResolvedValue(
        AuthorizationResult.forbidden("No."),
      );

      // Act
      const reply = await act();

      // Assert
      expect(reply).toMatchObject({
        kind,
        message: expect.stringContaining("another account"),
      });
      expect(EndatixApi).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["publish", startPublicationAction],
    ["follow a publication", readPublicationAction],
  ])("asks a page from before an update to reload to %s", async (_, act) => {
    // Act: such a page sends the form's id alone.
    const reply = await act("42" as never, "77" as never, []);

    // Assert
    expect(reply).toEqual({
      kind: "failed",
      message: "Reload the page and try again.",
    });
    expect(EndatixApi).not.toHaveBeenCalled();
  });

  it("asks a page from before an update to reload to discard", async () => {
    // Act
    const reply = await discardDraftAction("42" as never, reviewed);

    // Assert
    expect(reply).toEqual({
      kind: "error",
      message: "Reload the page and try again.",
    });
    expect(EndatixApi).not.toHaveBeenCalled();
  });

  it("says signed out when the token expires while the account is read", async () => {
    // Arrange
    const expired = AuthorizationResult.error({
      type: AuthorizationErrorType.InvalidTokenError,
    });
    getAuthorizationData.mockResolvedValue(expired);
    checkAllPermissions.mockResolvedValue(expired);

    // Act & Assert
    expect(await saveDraftAction(owner, whole())).toEqual({
      kind: "auth",
      message: expect.stringContaining("signed out"),
    });
  });

  it("does not say signed out when the account could not be checked", async () => {
    // Arrange
    getAuthorizationData.mockResolvedValue(AuthorizationResult.error());

    // Act & Assert
    expect(await saveDraftAction(owner, whole())).toEqual({
      kind: "error",
      message: "Could not check your account. Try again.",
    });
  });
});

describe("the ID that a draft names a person by", () => {
  it.each([
    [
      "is not the one of an external sign-in",
      AuthorizationResult.success({ userId: "external", localUserId: "7" }),
      "7",
    ],
    [
      "is missing without a local account",
      AuthorizationResult.success({ userId: "external" }),
      undefined,
    ],
    ["is missing without an answer", AuthorizationResult.error(), undefined],
  ])("%s", async (_, answer, expected) => {
    // Arrange
    getAuthorizationData.mockResolvedValue(answer);

    // Act & Assert
    expect(await localUserId({ getAuthorizationData })).toBe(expected);
  });
});

describe("saving", () => {
  it("replaces the observed draft without reading the page again", async () => {
    // Arrange
    drafts.replace.mockResolvedValue(ApiResult.success(head));

    // Act
    const reply = await saveDraftAction(owner, whole(head.jsonData));

    // Assert
    expect(drafts.replace).toHaveBeenCalledWith("42", observed, head.jsonData);
    expect(reply).toEqual({ kind: "saved", head });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  const batch = {
    sessionId: "tab",
    saveNo: 4,
    contentHash: "h",
    records: [],
  } as never;

  it.each([
    [4, "acknowledged"],
    [3, "error"],
  ])("answers a journal confirmed as save %s with %s", async (saveNo, kind) => {
    // Arrange
    const acknowledgement = { version: "9", contentHash: "h", saveNo };
    drafts.append.mockResolvedValue(ApiResult.success(acknowledgement));

    // Act
    const reply = await saveDraftAction(owner, { ...whole(), batch });

    // Assert
    expect(drafts.append).toHaveBeenCalledWith("42", observed, {
      ...(batch as object),
      jsonData: "{}",
    });
    expect(drafts.replace).not.toHaveBeenCalled();
    expect(reply.kind).toBe(kind);
  });

  it("answers a moved draft with that draft", async () => {
    // Arrange
    drafts.replace.mockResolvedValue(stale);

    // Act & Assert
    expect(await saveDraftAction(owner, whole())).toEqual({
      kind: "stale",
      head,
    });
  });

  it("takes a moved draft that holds this very survey for this save", async () => {
    // Arrange: the same content with its keys in another order.
    const landed = { ...head, jsonData: '{"pages":[],"title":"Mine"}' };
    drafts.replace.mockResolvedValue(
      ApiResult.preconditionFailed("Stale.", {
        statusCode: 412,
        payload: { draft: landed },
      }),
    );

    // Act
    const reply = await saveDraftAction(
      owner,
      whole('{"title":"Mine","pages":[]}'),
    );

    // Assert
    expect(reply).toEqual({ kind: "saved", head: landed });
  });

  it.each([
    [
      "a bad request",
      ApiResult.validationError("No.", undefined, { statusCode: 400 }),
      "rejected",
    ],
    ["a conflict", ApiResult.validationError("No."), "error"],
    ["a missing permission", ApiResult.forbiddenError("No."), "error"],
    ["an expired session", ApiResult.authError("No."), "auth"],
    ["too many saves", ApiResult.rateLimitError("No."), "offline"],
    ["a server error", ApiResult.serverError("No."), "offline"],
    ["a lost reply", ApiResult.networkError("No."), "offline"],
    ["an unreadable reply", ApiResult.jsonParseError("No."), "offline"],
  ])("answers %s as %s", async (_, answer, kind) => {
    // Arrange
    drafts.replace.mockResolvedValue(answer);

    // Act & Assert
    expect(await saveDraftAction(owner, whole())).toEqual({
      kind,
      message: expect.any(String),
    });
  });
});

it("reads the moved draft when the refusal does not carry it", async () => {
  // Arrange
  const bare = ApiResult.preconditionFailed("Stale.", { statusCode: 412 });
  drafts.replace.mockResolvedValue(bare);
  publications.start.mockResolvedValue(bare);
  drafts.get.mockResolvedValue(ApiResult.success(head));

  // Act & Assert
  expect(await saveDraftAction(owner, whole())).toEqual({
    kind: "stale",
    head,
  });
  expect(await startPublicationAction(owner, observed, [])).toEqual({
    kind: "stale",
    head,
  });
});

describe("publishing", () => {
  it.each([
    ["a started run", ApiResult.success(run), { kind: "run", run }],
    ["a moved draft", stale, { kind: "stale", head }],
    [
      "a server error",
      ApiResult.serverError("Down.", { statusCode: 502 }),
      { kind: "retry", mayHaveStarted: true },
    ],
    [
      "a publication that is running",
      ApiResult.conflictError(
        "Running.",
        { statusCode: 409, existingId: "76" },
        "publication_in_progress",
      ),
      { kind: "running", id: "76" },
    ],
    [
      "a busy form",
      unavailable("publication_busy", 3),
      { kind: "retry", afterSeconds: 3 },
    ],
    [
      "an unconfirmed start",
      unavailable("publication_unconfirmed"),
      { kind: "retry", mayHaveStarted: true },
    ],
    [
      "a lost reply",
      ApiResult.networkError("Timeout."),
      { kind: "retry", mayHaveStarted: true },
    ],
    [
      "any other refusal",
      ApiResult.validationError("Broken."),
      { kind: "failed", message: "Broken." },
    ],
  ])("maps %s", async (_, answer, reply) => {
    // Arrange
    publications.start.mockResolvedValue(answer);
    const proofs = [{ key: "k", reviewToken: "t" }];

    // Act & Assert
    expect(await startPublicationAction(owner, observed, proofs)).toEqual(
      reply,
    );
    expect(publications.start).toHaveBeenCalledExactlyOnceWith("42", observed, {
      acknowledgedFindingProofs: proofs,
    });
  });

  it.each([
    [
      "a server error",
      ApiResult.serverError("Down.", { statusCode: 500 }),
      "unknown",
    ],
    ["a lost reply", ApiResult.networkError("Timeout."), "unknown"],
    [
      "a missing publication",
      ApiResult.notFoundError("Gone.", { statusCode: 404 }),
      "failed",
    ],
  ])("reads %s as %s", async (_, answer, kind) => {
    // Arrange
    publications.get.mockResolvedValue(answer);

    // Act & Assert
    expect((await readPublicationAction(owner, "77")).kind).toBe(kind);
  });

  it.each([
    ["the running one", ApiResult.success(run), run],
    ["none", ApiResult.success(null), null],
    [
      "none from an older API",
      ApiResult.notFoundError("Not found.", { statusCode: 404 }),
      null,
    ],
    [
      "none from a busy one",
      ApiResult.serverError("Busy.", { statusCode: 503 }),
      null,
    ],
  ])("finds %s", async (_, answer, found) => {
    // Arrange
    publications.running.mockResolvedValue(answer);

    // Act & Assert
    expect(await findRunningPublication(owner)).toEqual(found);
  });

  it("refreshes the form's pages once the live form changed", async () => {
    // Arrange
    const ended = {
      ...run,
      committedAt: "2026-12-22T10:00:00Z",
      completedAt: "2026-12-22T10:00:01Z",
    };
    publications.get
      .mockResolvedValueOnce(ApiResult.success(run))
      .mockResolvedValueOnce(ApiResult.success(ended));

    // Act & Assert
    await readPublicationAction(owner, "77");
    expect(revalidatePath).not.toHaveBeenCalled();
    await readPublicationAction(owner, "77");
    expect(vi.mocked(revalidatePath).mock.calls.flat()).toEqual([
      "/(main)/forms",
      "/(main)/forms/42",
    ]);
  });
});
