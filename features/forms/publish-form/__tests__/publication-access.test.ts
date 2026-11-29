import { beforeEach, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { AuthorizationResult, AuthorizationErrorType } from "@/features/auth/authorization";
import { Result } from "@/lib/result";
import { readEditorCheck, readPublication, startCheck, startPublication } from "../publication.action";
import { pollInterruption } from "../publication-interruption";

const {auth, grant, flag} = vi.hoisted(() => ({auth:vi.fn(), grant:vi.fn(), flag:vi.fn()}));
vi.mock("@/auth", () => ({auth}));
vi.mock("next/cache", () => ({revalidatePath: vi.fn()}));
vi.mock("@/lib/feature-flags/form-publish.server", () => ({formPublishFlag:flag}));
vi.mock("@/features/auth/authorization", async original => ({
  ...await original<typeof import("@/features/auth/authorization")>(),
  authorization: async () => ({checkAllPermissions:grant,getAuthorizationData:async () => AuthorizationResult.success({tenantId:"3",userId:"new"})}),
}));

beforeEach(() => {
  auth.mockResolvedValue({accessToken:"synthetic"});
  grant.mockResolvedValue(AuthorizationResult.success());
  flag.mockResolvedValue(true);
});

it("refreshes visited summaries on admission even if the publisher leaves before the first poll", async () => {
  // Arrange
  vi.stubEnv("ENDATIX_BASE_URL","https://api.example.test");
  const queued = {id:"42", formId:"16", status:"queued"};
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(queued, {status:202})));
  const observed = {scope: JSON.stringify(["3","new","16"]), version:"7"};

  // Act
  const {result} = await startPublication("16",observed,{partials:{policy:"keep_all"},acknowledgedFindings:[]});

  // Assert
  expect(result).toMatchObject({value: queued});
  expect(revalidatePath).toHaveBeenCalledWith("/forms/16");
  expect(revalidatePath).toHaveBeenCalledWith("/forms");
});

it("lets an editor view the latest observation without granting permission to run a check", async () => {
  // Arrange
  vi.stubEnv("ENDATIX_BASE_URL", "https://api.example.test");
  const send = vi.fn().mockResolvedValue(Response.json({id:"42", status:"checking"}));
  vi.stubGlobal("fetch", send);
  const observed = {scope:JSON.stringify(["3","new","16"]), version:"0", baselineToken:"a".repeat(64)};
  grant.mockImplementation(async (required:string[]) => required.includes("forms.publish")
    ? AuthorizationResult.forbidden() : AuthorizationResult.success());
  // Act
  const read = await readEditorCheck("16",observed);
  const start = await startCheck("16",observed,true);
  // Assert
  expect(read).toMatchObject({value:{id:"42"}});
  expect(start).toMatchObject({statusCode:403});
  expect(grant).toHaveBeenCalledWith(["access.apps.hub","forms.edit","forms.view"]);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0]).toContain("/forms/16/publications/latest-check");
});

it.each([
  '["4","new","16"]', '["3","old","16"]', '["3","new","17"]',
])("rejects another editor scope %s before publishing or watching", async scope => {
  // Arrange
  vi.stubEnv("ENDATIX_BASE_URL","https://api.example.test");
  const send = vi.fn();
  vi.stubGlobal("fetch",send);
  // Act
  const {result} = await startPublication("16",{version:"7",scope},{partials:{policy:"keep_all"},acknowledgedFindings:[]});
  // Assert
  expect(result).toMatchObject({statusCode:401});
  expect(await readPublication("16","42",scope)).toMatchObject({statusCode:401});
  expect(send).not.toHaveBeenCalled();
});

it.each([
  {grantResult:AuthorizationResult.forbidden(), reason:"forbidden", status:403},
  {grantResult:AuthorizationResult.unauthenticated(), reason:"auth", status:401},
  {grantResult:AuthorizationResult.error({type:AuthorizationErrorType.InvalidTokenError}), reason:"auth", status:401},
  {grantResult:AuthorizationResult.error(), reason:undefined, status:503},
])("preserves the authorization service's $status outcome on a progress read", async ({grantResult, reason, status}) => {
  grant.mockResolvedValueOnce(grantResult);
  const result = await readPublication("16","42","editor-scope");
  expect(result).toMatchObject({statusCode:status});
  expect(Result.isError(result) && pollInterruption(result)).toBe(reason);
});

it("distinguishes a signed-out session from a missing publish grant", async () => {
  auth.mockResolvedValueOnce(null);
  const result = await readPublication("16","42","editor-scope");
  expect(result).toMatchObject({statusCode:401,errorCode:"authentication_required"});
  expect(grant).not.toHaveBeenCalled();
});

it("passes the editor-mode error code through the action when draft publishing is switched off", async () => {
  flag.mockResolvedValueOnce(false);
  const result = await readPublication("16","42","editor-scope");
  expect(result).toMatchObject({errorCode:"editor_mode_changed"});
  expect(Result.isError(result) && pollInterruption(result)).toBe("modeChanged");
});
