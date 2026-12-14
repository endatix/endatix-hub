import { beforeEach, expect, it, vi } from "vitest";
import { describeCreatedForm } from "../server";
import type { authorization } from "@/features/auth/authorization";
import { formPublishFlag } from "@/lib/feature-flags/form-publish.server";

vi.mock("@/features/auth", () => ({getSession: async () => ({accessToken: "token"})}));
vi.mock("@/lib/feature-flags", () => ({personalizationFlag: async () => false}));
vi.mock("@/lib/feature-flags/form-publish.server", () => ({formPublishFlag: vi.fn()}));
const id = "1576477699747086336";
const actor = vi.fn().mockResolvedValue({success:true,data:{tenantId:"3",userId:"7"}});
const access = {getAuthorizationData:actor,checkAllPermissions:vi.fn().mockResolvedValue({success:true})} as unknown as Awaited<ReturnType<typeof authorization>>;
const json = JSON.stringify({ pages:[{name:"one",elements:[{type:"text",name:"answer"}]}] });

beforeEach(() => vi.mocked(formPublishFlag).mockResolvedValue(true));

it("keeps a precise saved version scoped to the creating actor", async () => {
  expect(await describeCreatedForm({id,draftVersion:"9007199254740993"},access,json)).toEqual({
    id, observation:{version:"9007199254740993",scope:'["3","7","1576477699747086336"]'},review:false,
  });
});

it.each([undefined,"0","01","1e0","9223372036854775808"])("does not invent proof for %s", async draftVersion => {
  // Act & Assert
  expect(await describeCreatedForm({id,draftVersion},access,json)).toEqual({id,notice:expect.stringContaining("saved draft version")});
  expect(actor).not.toHaveBeenCalled();
});

it("keeps old API creation-only and explains a disabled new producer", async () => {
  // Arrange
  vi.mocked(formPublishFlag).mockResolvedValue(false);
  // Act & Assert
  expect(await describeCreatedForm({id},access,json)).toEqual({id});
  expect(await describeCreatedForm({id,draftVersion:"1"},access,json)).toMatchObject({id,notice:expect.stringContaining("disabled")});
  expect(actor).not.toHaveBeenCalled();
});

it("routes an acknowledgement-required Hub diagnostic to the designer before publication", async () => {
  // Arrange
  // A file question that stores answers inline is a critical Hub diagnostic.
  const elements = [{name:"upload",type:"file",storeDataAsText:true}];
  // Act & Assert
  expect(await describeCreatedForm({id,draftVersion:"1"},access,JSON.stringify({pages:[{name:"p1",elements}]}))).toMatchObject({id,review:true});
});
