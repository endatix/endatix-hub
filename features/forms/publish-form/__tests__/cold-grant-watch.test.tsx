import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { DraftAutosave } from "@/lib/survey-features/draft-autosave/controller";
import { usePublication } from "../use-publication";

vi.mock("@/auth", () => ({ auth: async () => ({ user: { id: "12" }, accessToken: "test-token" }) }));
vi.mock("@/lib/feature-flags/form-publish.server", () => ({ formPublishFlag: async () => true }));
// A cache miss invokes the real provider and HTTP client on every permission check.
vi.mock("next/cache", () => ({ unstable_cache: (load: () => Promise<unknown>) => load, revalidatePath: vi.fn() }));

const head = { version: "7", jsonData: "{}", contentHash: "draft", hasUnpublishedChanges: true, recordsSinceSnapshot: 0 };
const operation = { id: "42", formId: "16", draftVersion: "7", status: "queued" };
const me = "GET /api/auth/me";
const start = "POST /api/forms/16/publications";
const progress = "GET /api/forms/16/publications/42";

function apiResponse(request: string, grantStatus: number) {
  switch (request) {
    case me:
      return grantStatus === 200
        ? Response.json({ tenantId:"3",userId:"12",isAdmin: false, permissions: ["access.apps.hub", "forms.edit", "forms.publish"] })
        : Response.json({ status: grantStatus, detail: "Grant lookup failed." }, { status: grantStatus });
    case "POST /api/forms/16/draft/checks":
      return Response.json({ draftVersion: "7", findings: [] });
    case "GET /api/forms/16/draft/diff":
      return Response.json({ publishedNumber: 1, changes: [] }, { headers: { ETag: '"7"' } });
    case "GET /api/forms/16/publications/latest-check": return Response.json({status:404},{status:404});
    case "check": return Response.json({...operation,id:"18",mode:"check",status:"checked",findings:{draftVersion:"7",findings:[]}});
    case start:
      return Response.json(operation, { status: 202 });
    case progress:
      return Response.json({ ...operation, status: "checking" });
    default:
      throw new Error(`Unexpected request: ${request}`);
  }
}

async function startWatch() {
  const requests: string[] = [];
  let grantStatus = 200;
  const grants:number[]=[];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const request = `${init.method} ${new URL(url).pathname}`;
    const operation = request === start && JSON.parse(String(init.body)).mode === "check" ? "check" : request;
    requests.push(operation);
    return apiResponse(operation, operation===me ? grants.shift() ?? grantStatus : grantStatus);
  });
  const controller = new DraftAutosave(DraftAutosave.empty(head), {
    sessionId: "tab", persist: vi.fn(), send: vi.fn(), change: vi.fn(), load: vi.fn(), online: () => true,
  });
  const session = { scope:JSON.stringify(["3","12","16"]), formId: "16", controller, head, local: [], published:vi.fn(), close: vi.fn(), interrupt: vi.fn() };
  const { result } = renderHook(() => usePublication(session));
  await waitFor(() => expect(result.current.busy).toBe(false));
  await act(() => result.current.publish());
  expect(result.current.watch).toBe("42");
  return { result, requests, grants, interrupt: session.interrupt, setGrantStatus: (status: number) => { grantStatus = status; } };
}

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv("ENDATIX_BASE_URL", "https://api.example.test");
  vi.stubEnv("ENDATIX_API_PREFIX", "/api");
});

it.each([[401, "auth"], [403, "forbidden"]] as const)("stops the watch when a cold /auth/me read returns %i", async (status, reason) => {
  // Arrange
  const watch = await startWatch();
  const afterStart = watch.requests.length;
  watch.setGrantStatus(status);
  // Act
  await act(async () => { await watch.result.current.retry(); });
  // Assert
  expect(watch.interrupt).toHaveBeenCalledWith(expect.objectContaining({ reason, publicationId: "42" }));
  expect(watch.result.current).toMatchObject({ watch: null, locked: false });
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  expect(watch.requests.slice(afterStart)).toEqual([me]);
  expect(watch.requests.filter(request => request === start)).toHaveLength(1);
});

it("keeps the active publication ID and retries its GET when a cold /auth/me read recovers", async () => {
  // Arrange
  const watch = await startWatch();
  const afterStart = watch.requests.length;
  watch.setGrantStatus(503);
  // Act & Assert
  await act(async () => { await watch.result.current.retry(); });
  expect(watch.result.current).toMatchObject({ watch: "42", locked: true, error: "Grant lookup failed." });
  watch.setGrantStatus(200);
  await act(async () => { await watch.result.current.retry(); });
  expect(watch.result.current.publication).toMatchObject({ id: "42", status: "checking" });
  expect(watch.interrupt).not.toHaveBeenCalled();
  // With the cache disabled, recovery checks both the grant and the editor identity.
  expect(watch.requests.slice(afterStart)).toEqual([me, me, me, progress]);
  expect(watch.requests.filter(request => request === start)).toHaveLength(1);
});

it("retries the admitted operation when identity temporarily fails after a successful grant",async()=>{
  const watch=await startWatch();
  const since=watch.requests.length;
  watch.grants.push(200,503);
  await act(()=>watch.result.current.retry());
  expect(watch.result.current).toMatchObject({watch:"42",error:"Grant lookup failed."});
  expect(watch.interrupt).not.toHaveBeenCalled();
  await act(()=>watch.result.current.retry());
  expect(watch.requests.slice(since)).toEqual([me,me,me,me,progress]);
  expect(watch.result.current.publication?.status).toBe("checking");
  expect(watch.requests.filter(r=>r===start)).toHaveLength(1);
});
