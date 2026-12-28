import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import {
  authorization,
  AuthorizationResult,
  Permissions,
} from "@/features/auth/authorization";
import { saveFormAccessAction } from "../save-form-access.action";
import { readWhoCanOpen } from "../who-can-open.server";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/features/auth/authorization", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth/authorization")>()),
  authorization: vi.fn(),
}));
vi.mock("@/features/telemetry", () => ({
  TelemetryLogger: { error: vi.fn(), warn: vi.fn() },
}));

const owner = { formId: "42", scope: '["1","7","42"]' };
const actor = { tenantId: "1", userId: "7" };
const getAuthorizationData = vi.fn();
const checkAllPermissions = vi.fn();
const checkPermission = vi.fn();
const request = vi.fn<typeof fetch>();
const sent = () => {
  const [url, init] = request.mock.lastCall!;
  return [String(url), init?.method, JSON.parse(String(init?.body))];
};
const problem = (status: number, fields: object) =>
  Response.json(
    { status, title: "Error", ...fields },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );

beforeEach(() => {
  vi.mocked(auth).mockResolvedValue({ accessToken: "token" } as never);
  vi.mocked(authorization).mockResolvedValue({
    checkAllPermissions,
    checkPermission,
    getAuthorizationData,
  } as never);
  getAuthorizationData.mockResolvedValue(AuthorizationResult.success(actor));
  checkAllPermissions.mockResolvedValue(AuthorizationResult.success(true));
  checkPermission.mockResolvedValue(AuthorizationResult.success(true));
  vi.stubEnv("ENDATIX_BASE_URL", "https://api.test");
  vi.stubGlobal("fetch", request);
});

describe("saving who can open a form", () => {
  it.each([
    [{ isPublic: true } as const],
    [{ isPublic: false } as const],
    [{ isPublic: false, limitOnePerUser: true } as const],
  ])("sends %j in one call", async (access) => {
    // Arrange
    request.mockResolvedValue(Response.json({}));

    // Act
    const reply = await saveFormAccessAction(owner, access);

    // Assert
    expect(reply).toEqual({ kind: "saved" });
    expect(request).toHaveBeenCalledOnce();
    expect(sent()).toEqual([
      expect.stringMatching(/\/forms\/42$/),
      "PATCH",
      access,
    ]);
    expect(checkAllPermissions).toHaveBeenCalledWith([
      Permissions.Access.Hub,
      Permissions.Forms.Edit,
    ]);
    expect(revalidatePath).toHaveBeenCalledWith("/(main)/forms/42");
  });

  it("keeps how many people responded more than once", async () => {
    // Arrange
    const detail = "4 people have already sent more than one response.";
    request.mockResolvedValue(
      problem(409, {
        detail,
        errorCode: "repeat_responses",
        peopleWithSeveral: 4,
      }),
    );

    // Act
    const reply = await saveFormAccessAction(owner, {
      isPublic: false,
      limitOnePerUser: true,
    });

    // Assert
    expect(reply).toEqual({
      kind: "refused",
      message: detail,
      peopleWithSeveral: 4,
    });
  });

  it.each([
    ["another conflict", { errorCode: "conflict", peopleWithSeveral: 4 }],
    ["an API that gives no count", {}],
    [
      "a count that is not one",
      { errorCode: "repeat_responses", peopleWithSeveral: "many" },
    ],
  ])("offers no count for %s", async (_, fields) => {
    // Arrange
    request.mockResolvedValue(problem(409, { detail: "No.", ...fields }));

    // Act
    const reply = await saveFormAccessAction(owner, { isPublic: true });

    // Assert
    expect(reply).toEqual({ kind: "refused", message: "No." });
  });

  it.each([
    ["a server error", async () => problem(500, { detail: "Down." })],
    ["a lost connection", () => Promise.reject(new TypeError("fetch failed"))],
  ])("may be tried again after %s", async (_, answer) => {
    // Arrange
    request.mockImplementation(answer);

    // Act
    const reply = await saveFormAccessAction(owner, { isPublic: true });

    // Assert
    expect(reply).toEqual({ kind: "unreachable" });
  });

  it("may be tried again when the API leaves the save without an answer", async ({
    onTestFinished,
  }) => {
    // Arrange
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    request.mockReturnValue(new Promise(() => {}));
    const answered = vi.fn();
    void saveFormAccessAction(owner, { isPublic: true }).then(answered);

    // Act
    await vi.advanceTimersByTimeAsync(44_000);
    expect(answered).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);

    // Assert
    expect(request).toHaveBeenCalledOnce();
    expect(answered).toHaveBeenCalledWith({ kind: "unreachable" });
  });

  it.each([
    [403, "You may not edit this form."],
    [404, "Form not found."],
  ])("is refused with the reason after a %i", async (status, detail) => {
    // Arrange
    request.mockResolvedValue(problem(status, { detail }));

    // Act
    const reply = await saveFormAccessAction(owner, { isPublic: true });

    // Assert
    expect(reply).toEqual({ kind: "refused", message: detail });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    [null],
    [{}],
    [{ isPublic: "false" }],
    [{ isPublic: false, limitOnePerUser: "yes" }],
    [{ isPublic: false, limitOnePerUser: false }],
  ])("sends nothing for %j, which is not a choice", async (choice) => {
    // Arrange
    request.mockResolvedValue(Response.json({}));

    // Act
    const reply = await saveFormAccessAction(owner, choice as never);

    // Assert
    expect(reply).toEqual({
      kind: "refused",
      message: "Could not save who can open the form.",
    });
    expect(request).not.toHaveBeenCalled();
  });

  it("may be tried again when the permission could not be checked", async () => {
    // Arrange
    checkAllPermissions.mockResolvedValue(AuthorizationResult.error());

    // Act
    const reply = await saveFormAccessAction(owner, { isPublic: true });

    // Assert
    expect(reply).toEqual({ kind: "unreachable" });
    expect(request).not.toHaveBeenCalled();
  });

  it("may be tried again when the account could not be checked", async () => {
    // Arrange
    getAuthorizationData.mockResolvedValue(AuthorizationResult.error());

    // Act
    const reply = await saveFormAccessAction(owner, { isPublic: true });

    // Assert
    expect(reply).toEqual({ kind: "unreachable" });
    expect(request).not.toHaveBeenCalled();
  });

  it("asks for the account that opened the form before it checks the permission", async () => {
    // Arrange
    getAuthorizationData.mockResolvedValue(
      AuthorizationResult.success({ ...actor, userId: "8" }),
    );
    checkAllPermissions.mockResolvedValue(AuthorizationResult.forbidden());

    // Act
    const reply = await saveFormAccessAction(owner, { isPublic: true });

    // Assert
    expect(reply).toEqual({
      kind: "refused",
      message:
        "You are signed in to another account. Sign in to the one that opened this form to change who can open it.",
    });
    expect(request).not.toHaveBeenCalled();
  });

  it("sends nothing without the permission to edit", async () => {
    // Arrange
    checkAllPermissions.mockResolvedValue(AuthorizationResult.forbidden());

    // Act
    const reply = await saveFormAccessAction(owner, { isPublic: true });

    // Assert
    expect(reply).toEqual({
      kind: "refused",
      message: "You don't have permission to edit this form.",
    });
    expect(request).not.toHaveBeenCalled();
  });
});

describe("reading who can open a form", () => {
  const form = {
    id: "42",
    name: "Survey",
    isEnabled: true,
    isPublic: false,
    limitOnePerUser: true,
  };

  it.each([
    [AuthorizationResult.success(true), "/forms/42/settings"],
    [AuthorizationResult.forbidden(), undefined],
  ])("links the settings only for an editor", async (mayEdit, settingsHref) => {
    // Arrange
    checkPermission.mockResolvedValue(mayEdit);
    request.mockResolvedValue(Response.json(form));

    // Act
    const answer = await readWhoCanOpen(owner);

    // Assert
    expect(answer).toMatchObject({
      success: true,
      data: {
        access: { isEnabled: true, isPublic: false, limitOnePerUser: true },
        settingsHref,
      },
    });
  });

  it.each([[null], ["2026-12-28T10:00:00Z"], [undefined]])(
    "says that the form was published at %s, as the API does",
    async (publishedAt) => {
      // Arrange
      request.mockResolvedValue(Response.json({ ...form, publishedAt }));

      // Act
      const answer = await readWhoCanOpen(owner);

      // Assert
      expect(answer).toMatchObject({ data: { access: { publishedAt } } });
    },
  );

  it("answers with a failure when the form cannot be read", async () => {
    // Arrange
    request.mockResolvedValue(problem(500, { detail: "Down." }));

    // Act & Assert
    expect(await readWhoCanOpen(owner)).toMatchObject({ success: false });
  });
});
