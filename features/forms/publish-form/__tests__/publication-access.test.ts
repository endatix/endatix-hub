import { beforeEach, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { AuthorizationResult, AuthorizationErrorType } from "@/features/auth/authorization";
import { Result } from "@/lib/result";
import { readEditorCheck, readEditorStatus, readPublication, startCheck, startPublication } from "../publication.action";
import { pollInterruption } from "../publication-interruption";

const {auth, grant, flag,actor} = vi.hoisted(() => ({auth:vi.fn(), grant:vi.fn(), flag:vi.fn(),actor:vi.fn()}));
vi.mock("@/auth", () => ({auth}));
vi.mock("next/cache", () => ({revalidatePath: vi.fn()}));
vi.mock("@/lib/feature-flags/form-publish.server", () => ({formPublishFlag:flag}));
vi.mock("@/features/auth/authorization", async original => ({
  ...await original<typeof import("@/features/auth/authorization")>(),
  authorization: async () => ({checkAllPermissions:grant,getAuthorizationData:actor}),
}));

beforeEach(() => {
  vi.stubEnv("ENDATIX_BASE_URL","https://api.example.test");
  vi.stubEnv("ENDATIX_API_PREFIX","/api");
  auth.mockResolvedValue({accessToken:"synthetic"});
  grant.mockResolvedValue(AuthorizationResult.success());
  flag.mockResolvedValue(true);
  actor.mockResolvedValue(AuthorizationResult.success({tenantId:"3",userId:"new"}));
});

it.each([[AuthorizationResult.error(),503],[AuthorizationResult.unauthenticated(),401],[AuthorizationResult.forbidden(),403]] as const)(
  "keeps the second identity lookup's failure classification (%j → %s)", async (failure,status)=>{
    actor.mockResolvedValueOnce(failure);
    const send=vi.fn();vi.stubGlobal("fetch",send);
    expect(await readPublication("16","42",'["3","new","16"]')).toMatchObject({statusCode:status});
    expect(send).not.toHaveBeenCalled();
  });

it("reads the fresh draft when another editor makes the first unpublished edit without changing the live number",async()=>{
  vi.stubEnv("ENDATIX_BASE_URL","https://api.example.test");
  const head={version:"8",activeNumber:2,hasUnpublishedChanges:true,contentHash:"updated",jsonData:"{}"};
  const send=vi.fn().mockResolvedValueOnce(Response.json({id:"16",activeNumber:2,hasUnpublishedChanges:true}))
    .mockResolvedValueOnce(Response.json(head,{headers:{ETag:'"8"'}}));
  vi.stubGlobal("fetch",send);
  const status=await readEditorStatus("16",{scope:'["3","new","16"]',version:"7",activeNumber:2,hasUnpublishedChanges:false});
  expect(status).toMatchObject({value:{activeNumber:2,fresh:head}});
  expect(send.mock.calls.map(([url])=>new URL(url).pathname)).toEqual(["/api/forms/16","/api/forms/16/draft"]);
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
