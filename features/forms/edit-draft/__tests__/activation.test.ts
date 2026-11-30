import { beforeEach, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { formPublishFlag } from "@/lib/feature-flags/form-publish.server";
import { Result } from "@/lib/result";
import { saveActiveDefinitionAction } from "../save-active-definition.action";
import { discardDraftAction, saveDraftAction } from "../save-draft.action";
import { ApiErrorType, ApiResult } from "@/lib/endatix-api/shared/api-result";

const { patch, replace, append, get, discard } = vi.hoisted(() => ({
  patch: vi.fn(),
  replace: vi.fn(),
  append: vi.fn(),
  get: vi.fn(),
  discard: vi.fn(),
}));
vi.mock("@/auth", () => ({
  auth: async () => ({ accessToken: "session-token" }),
}));
vi.mock("next/server", async actual => ({
  ...await actual<typeof import("next/server")>(), connection: vi.fn(async () => {}),
}));
vi.mock("@/lib/feature-flags/factories/flag-factory-provider", () => ({
  flagFactoryProvider: { getFactory: () => { throw new Error("A cohort cannot select the editor write contract."); } },
}));
vi.mock("@/lib/endatix-api", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/endatix-api")>()),
  EndatixApi: class {
    patch = patch;
    forms = { drafts: { replace, append, get, discard } };
  },
}));
vi.mock("@/features/auth/authorization", async (importActual) => ({
  ...(await importActual<typeof import("@/features/auth/authorization")>()),
  authorization: async () => ({
    requireAllPermissions: vi.fn(),
    checkAllPermissions: async () => ({ success: true }),
    getAuthorizationData: async () => ({
      success: true,
      data: { userId: "14", tenantId: "82" },
    }),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const request = { jsonData: '{"title":"Edit"}', version: "9007199254740999" };
const scope = JSON.stringify(["82", "14", "17"]);
beforeEach(() => {
  vi.stubEnv("FLAG_PROVIDER", "posthog");
  vi.stubEnv("POSTHOG_PROJECT_TOKEN", "test-token");
  patch.mockResolvedValue({ success: true, data: {} });
  replace.mockResolvedValue({
    success: true,
    data: { version: "9007199254741000" },
  });
});

it("gates discard on editor mode and identity and returns even a headless 412 for explicit reload", async () => {
  const observed = {version:"9", liveTarget:{publishedNumber:2,liveTargetToken:"proof"}};
  vi.stubEnv("FLAG_FORM_PUBLISH","false");
  expect((await discardDraftAction("17",scope,observed)).kind).toBe("modeChanged");
  vi.stubEnv("FLAG_FORM_PUBLISH","true");
  expect((await discardDraftAction("17","different-actor",observed)).kind).toBe("auth");
  expect(discard).not.toHaveBeenCalled();
  discard.mockResolvedValue({success:false,error:{type:ApiErrorType.PreconditionFailed,details:{statusCode:412}}});
  expect(await discardDraftAction("17",scope,observed)).toEqual({kind:"stale",head:undefined});
  expect(discard).toHaveBeenCalledExactlyOnceWith("17",observed);
  expect(get).not.toHaveBeenCalled();
});

it.each([
  { returned: "100", kind: "saved" },
  { returned: "101", kind: "stale" },
])("reads the exact acknowledged journal head before reporting $kind", async ({ returned, kind }) => {
  vi.stubEnv("FLAG_FORM_PUBLISH", "true");
  const batch = { jsonData: request.jsonData, records: [{ seq: 0 }], clientSessionId: "editor", saveNo: 4, contentHash: "writer" };
  append.mockResolvedValue({ success: true, data: { version: "100", saveNo: 4 } });
  get.mockResolvedValue({ success: true, data: { version: returned } });
  expect(await saveDraftAction("17", scope, { ...request, batch })).toMatchObject({ kind, head: { version: returned } });
  expect(append).toHaveBeenCalledWith("17", request.version, batch);
  expect(revalidatePath).toHaveBeenCalledWith("/forms/17");
  expect(revalidatePath).toHaveBeenCalledWith("/forms");
  expect(revalidatePath).toHaveBeenCalledWith("/forms/folders/[folderSlug]", "page");
});

it.each([
  { response: ApiResult.validationError("Invalid draft", undefined, { statusCode: 400 }), kind: "rejected", message: "Invalid draft" },
  { response: ApiResult.validationError("Validation unavailable"), kind: "error", message: "Validation unavailable" },
  { response: ApiResult.authError("Sign in again"), kind: "auth", message: "Sign in again" },
  { response: ApiResult.networkError("Connection lost"), kind: "offline", message: "Connection lost" },
  { response: ApiResult.serverError("Save failed"), kind: "error", message: "Save failed" },
])("reports '$message' as $kind without refreshing the form", async ({ response, kind, message }) => {
  // Arrange
  vi.stubEnv("FLAG_FORM_PUBLISH", "true");
  replace.mockResolvedValueOnce(response);

  // Act
  const result = await saveDraftAction("17", scope, request);

  // Assert
  expect(result).toEqual({ kind, message });
  expect(revalidatePath).not.toHaveBeenCalled();
});

it("keeps the immediate save usable and rejects a stale draft tab when rollout is off", async () => {
  vi.stubEnv("FLAG_FORM_PUBLISH", undefined);
  expect(await formPublishFlag()).toBe(false);
  expect(
    Result.isSuccess(await saveActiveDefinitionAction("17", request.jsonData, scope)),
  ).toBe(true);
  expect(patch).toHaveBeenCalledWith("/forms/17/definition", {
    isDraft: false,
    jsonData: request.jsonData,
  });
  expect((await saveDraftAction("17", scope, request)).kind).toBe("modeChanged");
  expect(replace).not.toHaveBeenCalled();
});

it("writes only the draft after activation, including when an older tab attempts a manual save", async () => {
  vi.stubEnv("FLAG_FORM_PUBLISH", "true");
  expect(await formPublishFlag()).toBe(true);
  expect(
    Result.isError(await saveActiveDefinitionAction("17", request.jsonData, scope)),
  ).toBe(true);
  expect(patch).not.toHaveBeenCalled();
  expect((await saveDraftAction("17", scope, request)).kind).toBe("saved");
  expect(replace).toHaveBeenCalledWith("17", request.version, request.jsonData);
});
