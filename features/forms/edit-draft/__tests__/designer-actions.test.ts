import { beforeEach, describe, expect, it, vi } from "vitest";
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

const drafts = { get: vi.fn(), replace: vi.fn() };
const publications = { start: vi.fn(), get: vi.fn() };
const checkAllPermissions = vi.fn();
const observed = { version: "8" };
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
  vi.mocked(authorization).mockResolvedValue({ checkAllPermissions } as never);
  vi.mocked(EndatixApi).mockImplementation(function () {
    return { forms: { drafts, publications } } as never;
  });
});

describe("who may call", () => {
  const save = () => saveDraftAction("42", observed, "{}");
  const start = () => startPublicationAction("42", observed, []);
  const read = () => readPublicationAction("42", "77");

  it.each([
    ["save", save, Permissions.Forms.Edit, "edit"],
    ["publish", start, Permissions.Forms.Publish, "publish"],
    ["follow a publication", read, Permissions.Forms.Publish, "publish"],
  ])("refuses to %s without the permission", async (_, act, grant, verb) => {
    // Arrange
    checkAllPermissions.mockResolvedValue(AuthorizationResult.forbidden("No."));

    // Act
    const reply = await act();

    // Assert
    expect(checkAllPermissions).toHaveBeenCalledWith([
      Permissions.Access.Hub,
      grant,
    ]);
    expect(reply).toEqual({
      kind: "failed",
      message: `You don't have permission to ${verb} this form.`,
    });
    expect(EndatixApi).not.toHaveBeenCalled();
  });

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
      kind: "failed",
      message: expect.stringContaining("signed out"),
    });
    expect(Result.isError(await readDraftAction("42"))).toBe(true);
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
      kind: "failed",
      message: expect.stringContaining("signed out"),
    });
  });
});

describe("saving", () => {
  it("replaces the observed draft and refreshes the designer route", async () => {
    // Arrange
    drafts.replace.mockResolvedValue(ApiResult.success(head));

    // Act
    const reply = await saveDraftAction("42", observed, head.jsonData);

    // Assert
    expect(drafts.replace).toHaveBeenCalledWith("42", observed, head.jsonData);
    expect(reply).toEqual({ kind: "saved", head });
    expect(revalidatePath).toHaveBeenCalledWith("/(main)/forms/42/design");
  });

  it("answers a moved draft with that draft", async () => {
    // Arrange
    drafts.replace.mockResolvedValue(stale);

    // Act & Assert
    expect(await saveDraftAction("42", observed, "{}")).toEqual({
      kind: "conflict",
      head,
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ["a bad request", ApiResult.validationError("No."), "failed"],
    ["a missing permission", ApiResult.forbiddenError("No."), "failed"],
    ["a server error", ApiResult.serverError("No."), "unconfirmed"],
    ["a lost reply", ApiResult.networkError("No."), "unconfirmed"],
    ["an unreadable reply", ApiResult.jsonParseError("No."), "unconfirmed"],
  ])("answers %s as %s", async (_, answer, kind) => {
    // Arrange
    drafts.replace.mockResolvedValue(answer);

    // Act & Assert
    expect(await saveDraftAction("42", observed, "{}")).toEqual({
      kind,
      message: expect.any(String),
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

it("reads the moved draft when the refusal does not carry it", async () => {
  // Arrange
  const bare = ApiResult.preconditionFailed("Stale.", { statusCode: 412 });
  drafts.replace.mockResolvedValue(bare);
  publications.start.mockResolvedValue(bare);
  drafts.get.mockResolvedValue(ApiResult.success(head));

  // Act & Assert
  expect(await saveDraftAction("42", observed, "{}")).toEqual({
    kind: "conflict",
    head,
  });
  expect(await startPublicationAction("42", observed, [])).toEqual({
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
      { kind: "retry" },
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
      { kind: "retry" },
    ],
    ["a lost reply", ApiResult.networkError("Timeout."), { kind: "retry" }],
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
    expect(await startPublicationAction("42", observed, proofs)).toEqual(reply);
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
    expect((await readPublicationAction("42", "77")).kind).toBe(kind);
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
    await readPublicationAction("42", "77");
    expect(revalidatePath).not.toHaveBeenCalled();
    await readPublicationAction("42", "77");
    expect(vi.mocked(revalidatePath).mock.calls.flat()).toEqual([
      "/(main)/forms",
      "/(main)/forms/42",
    ]);
  });
});
