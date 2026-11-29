import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import type { FormCheckFinding, FormPublication } from "@/lib/endatix-api/forms/types";
import {head,queued,completed,session} from "./publication-fixture";
import * as actions from "../publication.action";
import { usePublication } from "../use-publication";
import { groupFindings } from "../finding-groups";
import { localFindings } from "../local-findings";
import {reviewStorageKey} from "../publication-run";

vi.mock("../publication.action", () => ({
  latestCheck:vi.fn(), startCheck:vi.fn(), readCheck:vi.fn(),
  readChecks: vi.fn(),
  readComparison: vi.fn(),
  readPublication: vi.fn(),
  startPublication: vi.fn(),
  readHead: vi.fn(),
}));

beforeEach(() => {
  localStorage.clear();
  vi.mocked(actions.latestCheck).mockResolvedValue(Result.error("Not found",undefined,undefined,{statusCode:404}));
  vi.mocked(actions.startCheck).mockResolvedValue(Result.success({...completed,id:"18",mode:"check",status:"checked",findings:{contentHash:"draft-hash",draftVersion:"7",outcome:"pass",findings:[]}}));
  vi.mocked(actions.readChecks).mockResolvedValue(
    Result.success({
      contentHash: head.contentHash,
      draftVersion: head.version,
      outcome: "pass",
      findings: [],
    }),
  );
  vi.mocked(actions.readComparison).mockResolvedValue(
    Result.success({ publishedNumber: 1, changes: [], eTag:'"7"' }),
  );
  vi.mocked(actions.readHead).mockResolvedValue(Result.success(head));
});

async function openRun(editor = session()) {
  const hook = renderHook(() => usePublication(editor));
  await waitFor(() => expect(hook.result.current.busy).toBe(false));
  return hook;
}

it("closes review without publishing when a version-zero baseline changes", async () => {
  const observed = {...head,version:"0",baselineToken:"a".repeat(64)};
  const winner = {...observed,baselineToken:"b".repeat(64)};
  const editor = {...session(),head:observed};
  vi.mocked(actions.startCheck).mockResolvedValueOnce(Result.success({...completed,id:"18",mode:"check",status:"checking",draftVersion:"0",baselineToken:observed.baselineToken}));
  vi.mocked(actions.readChecks).mockResolvedValueOnce(Result.success({draftVersion:"0",baselineToken:observed.baselineToken,contentHash:"same",outcome:"pass",findings:[]}));
  vi.mocked(actions.readComparison).mockResolvedValueOnce(Result.success({eTag:'"0"',baselineToken:observed.baselineToken,publishedNumber:null,changes:[]}))
    .mockResolvedValueOnce(Result.success({eTag:'"0"',baselineToken:winner.baselineToken,publishedNumber:1,changes:[]}));
  vi.mocked(actions.readHead).mockResolvedValueOnce(Result.success(winner));
  const {result} = await openRun(editor);
  await act(() => result.current.publish());
  expect(editor.close).toHaveBeenCalledOnce();
  expect(actions.startPublication).not.toHaveBeenCalled();
});

it("retains matched blocking findings on a comparison failure without permitting Review", async () => {
  const blocker:FormCheckFinding = {key:"x",code:"invalid",origin:"server",message:"Fix x",severity:"error",blocking:true,requiresAck:false,path:{}};
  vi.mocked(actions.readChecks).mockResolvedValueOnce(Result.success({draftVersion:"7",contentHash:"same",outcome:"block",findings:[blocker]}));
  vi.mocked(actions.readComparison).mockRejectedValueOnce(new Error("comparison unavailable"));
  const {result} = await openRun();
  expect(result.current.findings).toEqual([blocker]);
  await act(() => result.current.publish());
  expect(result.current.step).toBe("sheet");
  expect(result.current.diff).toBeUndefined();
});

it("finishes editor head reconciliation when Done precedes the head read", async () => {
  const editor = session(), read = Promise.withResolvers<Awaited<ReturnType<typeof actions.readHead>>>();
  vi.mocked(actions.readHead).mockReturnValueOnce(read.promise);
  vi.mocked(actions.startPublication).mockResolvedValueOnce({result:Result.success(queued),stale:undefined});
  vi.mocked(actions.readPublication).mockResolvedValueOnce(Result.success(completed));
  const hook = await openRun(editor);
    await act(() => hook.result.current.publish());
  await act(async () => {await hook.result.current.retry();});
  act(() => hook.result.current.close());
  hook.unmount();
  read.resolve(Result.success({...head,hasUnpublishedChanges:false,activeNumber:2}));
  await waitFor(() => expect(editor.controller.savedHead.activeNumber).toBe(2));
});

function referenceDraft(declared:boolean) {
  const doc = {elements:[{type:"text", name:"one", visibleIf:"{Role} = 1"}, {type:"text", name:"two", title:"Hello {ROLE}"}]};
  const properties = {definition:{elements:[{type:"text",name:"city"}]},presets:[],totalPresets:0};
  return session(localFindings(JSON.stringify(doc), declared ? properties : null));
}

it("drops both stored and in-memory consent when the editor or draft changes",async()=>{
  const original=referenceDraft(true);
  const hook=renderHook(({editor})=>usePublication(editor),{initialProps:{editor:original}});
  await waitFor(()=>expect(hook.result.current.busy).toBe(false));
  act(()=>hook.result.current.acknowledge(groupFindings(hook.result.current.findings)[0],true));
  const key=original.local[0].key;
  expect(hook.result.current.remembered).toContain(key);
  for (const editor of [{...original,scope:"another-account"},{...original,head:{...head,version:"8"}}]) {
    hook.rerender({editor});
    expect(hook.result.current.remembered ?? []).not.toContain(key);
  }
  hook.unmount();
  expect(actions.startPublication).not.toHaveBeenCalled();
});

it("revokes in-memory consent on a storage change without granting unseen keys",async()=>{
  // Arrange
  const editor=referenceDraft(true),hook=await openRun(editor);
  const key=reviewStorageKey(editor.scope,editor.head);
  const group=groupFindings(hook.result.current.findings)[0];
  act(()=>hook.result.current.acknowledge(group,true));
  // Act: another tab replaces its record for the same editor and reviewed draft.
  const other={...group.members[0],key:"another-finding"};
  const peer=await openRun({...editor,local:[...editor.local,other]});
  act(()=>peer.result.current.acknowledge(group,false));
  act(()=>peer.result.current.acknowledge(groupFindings([other])[0],true));
  act(()=>window.dispatchEvent(new StorageEvent("storage",{key:key+group.keys[0],newValue:null})));
  // Assert
  expect(hook.result.current.remembered).toEqual([]);
  await act(()=>hook.result.current.publish());
  expect(actions.startPublication).not.toHaveBeenCalled();
});

it("pins the explicitly watched competing draft after its first valid read",async()=>{
  const editor=session(),hook=await openRun(editor);
  vi.mocked(actions.startPublication).mockResolvedValueOnce({stale:undefined,result:Result.error("Busy",undefined,undefined,{statusCode:409,existingId:"42"})});
  await act(()=>hook.result.current.publish());act(()=>hook.result.current.watchConflict());
  vi.mocked(actions.readPublication).mockResolvedValueOnce(Result.success({...queued,draftVersion:"6",status:"checking"}));
  await act(()=>hook.result.current.retry());
  expect(hook.result.current.publication?.draftVersion).toBe("6");
  vi.mocked(actions.readPublication).mockResolvedValueOnce(Result.success(completed));
  await act(()=>hook.result.current.retry());
  expect(editor.interrupt).toHaveBeenCalledWith(expect.objectContaining({reason:"unavailable",publicationId:"42"}));
  expect(editor.published).not.toHaveBeenCalled();expect(actions.startPublication).toHaveBeenCalledOnce();
});

it("does not regrant a revoked finding when another tab checks a different finding",async()=>{
  const x=referenceDraft(true).local[0],y={...x,key:"another-warning"};
  const editor=session([x,y]);
  localStorage.setItem(`publication-checks:v3:${JSON.stringify([editor.scope,head.version,null])}`,JSON.stringify([x.key,y.key]));
  const a=await openRun(editor);
  const [gx,gy]=groupFindings(editor.local);
  expect(a.result.current.remembered).not.toContain(y.key);
  act(()=>a.result.current.acknowledge(gx,true));
  const b=await openRun(editor);
  expect(b.result.current.remembered).toContain(x.key);
  act(()=>a.result.current.acknowledge(gx,false));
  act(()=>b.result.current.acknowledge(gy,true)); // No storage event delivered to B.
  expect(b.result.current.remembered).toEqual([y.key]);
  expect((await openRun(editor)).result.current.remembered).toEqual([y.key]);
  await act(()=>b.result.current.publish());
  expect(actions.startPublication).not.toHaveBeenCalled();
});

it("rechecks each durable finding after asynchronous comparison and before sending",async()=>{
  const editor=referenceDraft(true),a=await openRun(editor),group=groupFindings(editor.local)[0];
  act(()=>a.result.current.acknowledge(group,true));
  const b=await openRun(editor);
  const compare=Promise.withResolvers<Awaited<ReturnType<typeof actions.readComparison>>>();
  vi.mocked(actions.readComparison).mockReturnValueOnce(compare.promise);
  let pending!:Promise<void>;
  act(()=>{pending=b.result.current.publish();});
  act(()=>a.result.current.acknowledge(group,false));
  await act(async()=>{compare.resolve(Result.success({publishedNumber:1,changes:[],eTag:'"7"'}));await pending;});
  expect(b.result.current.remembered).not.toContain(group.keys[0]);
  expect(actions.startPublication).not.toHaveBeenCalled();
});

it("requires fresh review when a finding changes under the same key",async()=>{
  const editor=referenceDraft(true),first=await openRun(editor),group=groupFindings(editor.local)[0];
  act(()=>first.result.current.acknowledge(group,true));first.unmount();
  const changed=session([{...editor.local[0],message:"A different reference needs review."}]);
  const second=await openRun(changed);
  expect(second.result.current.remembered).not.toContain(group.keys[0]);
  await act(()=>second.result.current.publish());
  expect(actions.startPublication).not.toHaveBeenCalled();
});

it.each([
  {draftVersion:"6"}, {formId:"22"}, {id:"55"}, {mode:"check"},
  {definitionId:null}, {definitionId:"0"}, {definitionNumber:null}, {definitionNumber:0}, {outcome:null},
])("does not announce an unbound or incomplete terminal read (%j)",async difference=>{
  const editor=session(),hook=await openRun(editor);
  vi.mocked(actions.startPublication).mockResolvedValueOnce({stale:undefined,result:Result.success(queued)});
  await act(()=>hook.result.current.publish());
  vi.mocked(actions.readPublication).mockResolvedValueOnce(Result.success({...completed,...difference} as FormPublication));
  await act(()=>hook.result.current.retry());
  expect(editor.published).not.toHaveBeenCalled();
  expect(editor.interrupt).toHaveBeenCalledWith(expect.objectContaining({reason:"unavailable",publicationId:"42"}));
  expect(actions.startPublication).toHaveBeenCalledOnce();
});

it("does not replace an observed commit with a different definition in the terminal response",async()=>{
  const editor=session(),hook=await openRun(editor);
  vi.mocked(actions.startPublication).mockResolvedValueOnce({stale:undefined,result:Result.success(queued)});
  await act(()=>hook.result.current.publish());
  vi.mocked(actions.readPublication).mockResolvedValueOnce(Result.success({...completed,status:"published"}))
    .mockResolvedValueOnce(Result.success({...completed,definitionId:"987",definitionNumber:3}));
  await act(()=>hook.result.current.retry());
  expect(hook.result.current.publication?.definitionNumber).toBe(2);
  await act(()=>hook.result.current.retry());
  expect(editor.interrupt).toHaveBeenCalledOnce();expect(editor.published).not.toHaveBeenCalled();
});

it("ignores ambiguous consent appended by an older tab between two current reviews", async () => {
  const legacy = "publication-checks:16";
  const first = await openRun(referenceDraft(true));
  act(() => first.result.current.acknowledge(groupFindings(first.result.current.findings)[0],true));

  first.unmount();
  // Older tabs read, union and write this name, retaining any marker in the array.
  const prior: string[] = JSON.parse(localStorage.getItem(legacy) ?? "[]");
  localStorage.setItem(legacy, JSON.stringify([...prior,"format:literal-reference-roots:1","reference/unknown:other","diagnostics:reviewed"]));
  const other = session([{...referenceDraft(true).local[0],key:"reference/unknown:other"}]);
  const fresh = await openRun(other);
  expect(fresh.result.current.step).toBe("sheet");
  expect(fresh.result.current.remembered).not.toContain("reference/unknown:other");
  expect(fresh.result.current.remembered).toContain("reference/unknown:role");
  expect(fresh.result.current.remembered).not.toContain("diagnostics:reviewed");
  act(() => fresh.result.current.acknowledge(groupFindings(fresh.result.current.findings)[0],true));

  fresh.unmount();
  expect((await openRun(other)).result.current.remembered).toContain("reference/unknown:other");
});

it.each([{prior:[]}, {prior:["lint:reference/unknown:role"]}, {prior:["reference/unknown:role"]}])("publishes the reviewed root with exactly the canonical key on the first POST (previous keys $prior)", async ({prior}) => {
  if (prior.length) localStorage.setItem("publication-checks:16", JSON.stringify(prior));
  const editor = referenceDraft(true);
  vi.mocked(actions.startPublication).mockResolvedValue({result:Result.success(completed),stale:undefined});
  const first = await openRun(editor);
  expect(first.result.current.step).toBe("sheet");
  expect(first.result.current.remembered ?? []).not.toContain("reference/unknown:role");
  act(() => first.result.current.acknowledge(groupFindings(first.result.current.findings)[0],true));

  expect(first.result.current.step).toBe("sheet");
  await act(() => first.result.current.publish());
  expect(actions.startPublication).toHaveBeenCalledWith("16",expect.objectContaining({version:"7",scope:"editor-scope"}),expect.objectContaining({acknowledgedFindings:[],acknowledgedFindingProofs:[]}));
  expect(actions.startPublication).toHaveBeenCalledOnce();
  first.unmount();
  const reopened = await openRun(editor);
  expect(reopened.result.current.remembered).toContain("reference/unknown:role");
});

it("does not pre-ack a newly required server root; merges the refused finding before explicit review", async () => {
  const editor = referenceDraft(false);
  localStorage.setItem("publication-checks:16", JSON.stringify(["seen:lint:reference/unknown:role","reference/unknown:other"]));
  const {result} = await openRun(editor);
  const server: FormCheckFinding = {...editor.local[0], origin:"server", severity:"warning",requiresAck:true,message:"Server requires review",reviewToken:"d".repeat(64)};
  vi.mocked(actions.startPublication).mockResolvedValue({result:Result.success(queued),stale:undefined});
  vi.mocked(actions.readPublication).mockResolvedValueOnce(Result.success({...queued, status:"refused",
    findings:{contentHash:head.contentHash,draftVersion:head.version,outcome:"warn",findings:[server]}}));
  expect(result.current.step).toBe("sheet");
  await act(() => result.current.publish());
  expect(actions.startPublication).toHaveBeenLastCalledWith("16",expect.objectContaining({version:"7",scope:"editor-scope"}),expect.objectContaining({acknowledgedFindings:[]}));
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  expect(result.current.findings).toEqual([server]);
  expect(result.current.remembered ?? []).not.toContain(server.key);
  await act(() => result.current.publish());
  expect(result.current.step).toBe("sheet");
  act(() => result.current.acknowledge(groupFindings(result.current.findings)[0],true));
  await act(() => result.current.publish());
  expect(actions.startPublication).toHaveBeenLastCalledWith("16",expect.objectContaining({version:"7",scope:"editor-scope"}),expect.objectContaining({acknowledgedFindings:[],acknowledgedFindingProofs:[{key:server.key,reviewToken:server.reviewToken}]}));
});

it.each(['"7"', '"8"'])("discards the cancelled publish comparison %s even after reopening", async eTag => {
  const editor = session([{key:"warn:email",code:"name/collision",origin:"hub",severity:"warning",requiresAck:true,blocking:false,path:{},message:"Review this name."}]);
  const old = await openRun(editor);
  act(() => old.result.current.acknowledge(groupFindings(old.result.current.findings)[0],true));
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof actions.readComparison>>>();
  vi.mocked(actions.readComparison).mockReturnValueOnce(pending.promise);
  let next!: Promise<void>;
  act(() => { next = old.result.current.publish(); });
  act(() => old.result.current.close());
  old.unmount();
  const reopened = await openRun(editor);
  await act(async () => {
    pending.resolve(Result.success({publishedNumber:1,changes:[],eTag}));
    await next;
  });
  expect(editor.close).toHaveBeenCalledOnce();
  expect(editor.controller.serverMoved).toBe(false);
  expect(actions.readHead).not.toHaveBeenCalled();
  expect(actions.startPublication).not.toHaveBeenCalled();
  expect(reopened.result.current.step).toBe("sheet");
  expect(reopened.result.current.remembered).toContain("warn:email");
});

it("invalidates pre-publication verification immediately on Cancel, before React unmounts the dialog", async () => {
  const editor = session();
  const {result} = await openRun(editor);
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof actions.readComparison>>>();
  vi.mocked(actions.readComparison).mockReturnValueOnce(pending.promise);
  let next!: Promise<void>;
  act(() => {next = result.current.publish(); result.current.close();});
  await act(async () => {
    pending.resolve(Result.error("Denied",undefined,"access_forbidden",{statusCode:403}));
    await next;
  });
  expect(editor.interrupt).not.toHaveBeenCalled();
  expect(editor.close).toHaveBeenCalledOnce();
});

it("ignores a late conflict head after the old dialog unmounts", async () => {
  const editor = session();
  const old = await openRun(editor);
  vi.mocked(actions.readComparison).mockResolvedValueOnce(Result.success({publishedNumber:1,changes:[],eTag:'"8"'}));
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof actions.readHead>>>();
  vi.mocked(actions.readHead).mockReturnValueOnce(pending.promise);
  let next!: Promise<void>;
  act(() => { next = old.result.current.publish(); });
  await waitFor(() => expect(actions.readHead).toHaveBeenCalledOnce());
  old.unmount();
  const reopened = await openRun(editor);
  await act(async () => {
    pending.resolve(Result.success({...head,version:"8",contentHash:"other"}));
    await next;
  });
  expect(editor.close).not.toHaveBeenCalled();
  expect(editor.controller.serverMoved).toBe(false);
  expect(reopened.result.current.step).toBe("sheet");
});

it.each([
  [403, "access_forbidden", "forbidden"],
  [401, "authentication_required", "auth"],
  [undefined, "editor_mode_changed", "modeChanged"],
] as const)("ends the local watch on %s/%s without starting another publication", async (statusCode,errorCode,reason) => {
  const editor = session();
  const {result} = await openRun(editor);
  vi.mocked(actions.startPublication).mockResolvedValueOnce({stale:undefined,result:Result.success(queued)});
  vi.mocked(actions.readPublication).mockResolvedValueOnce(Result.error("Access changed",undefined,errorCode,{statusCode}));
  await act(() => result.current.publish());
  await act(async () => {document.dispatchEvent(new Event("visibilitychange"));});
  expect(editor.interrupt).toHaveBeenCalledWith({reason,message:"Access changed",publicationId:"42"});
  expect(result.current).toMatchObject({watch:null, locked:false});
  await act(async () => {document.dispatchEvent(new Event("visibilitychange")); await result.current.retry();});
  expect(actions.readPublication).toHaveBeenCalledOnce();
  expect(actions.startPublication).toHaveBeenCalledOnce();
  expect(actions.readChecks).toHaveBeenCalledOnce();
});

it.each(['"8"', null])("does not review an unbound comparison after a second editor saved (ETag %s)", async eTag => {
  const editor = session();
  const {result} = renderHook(() => usePublication(editor));
  await waitFor(() => expect(result.current.busy).toBe(false));
  vi.mocked(actions.readComparison).mockResolvedValueOnce(Result.success({publishedNumber:1,changes:[],eTag}));
  vi.mocked(actions.readHead).mockResolvedValueOnce(Result.success({...head,version:"8",contentHash:"elsewhere"}));
  await act(() => result.current.publish());
  expect(result.current.step).toBe("sheet");
  expect(editor.controller.serverMoved).toBe(true);
  expect(editor.close).toHaveBeenCalledOnce();
  expect(actions.startPublication).not.toHaveBeenCalled();
});

it("holds a previously reviewed draft in Checks if the comparison has no ETag and the head has not moved", async () => {
  localStorage.setItem("publication-checks:16", "[]");
  const editor = session();
  vi.mocked(actions.readComparison).mockResolvedValueOnce(Result.success({publishedNumber:1,changes:[],eTag:null}));
  const {result} = renderHook(() => usePublication(editor));
  await waitFor(() => expect(result.current.busy).toBe(false));
  expect(result.current.step).toBe("sheet");
  expect(result.current.diff).toBeUndefined();
  expect(result.current.error).toContain("verify which draft");
  expect(editor.close).not.toHaveBeenCalled();
  expect(actions.startPublication).not.toHaveBeenCalled();
});

it.each([
  { formId: "17" }, { draftVersion: "8" }, { id: "" }, { id: " " }, { id: 42 },
  { mode: "check" }, { mode: null }, { mode: "" }, { status: "checked" }, { status: null },
])("reconciles a mismatched admission %j without watching or publishing again", async difference => {
  // Arrange: the wire response need not conform to the publish-only DTO.
  const receipt = { ...completed, ...difference } as FormPublication;
  vi.mocked(actions.startPublication).mockResolvedValueOnce({ result: Result.success(receipt), stale: undefined });
  const editor = session();
  const { result } = await openRun(editor);
  // Act
  await act(() => result.current.publish());
  await act(async () => { await result.current.retry(); await result.current.publish(); });
  // Assert
  expect(result.current).toMatchObject({ step: "sheet", watch: null, publication: undefined });
  expect(editor.interrupt).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining("original request may have run") }));
  expect(actions.readHead).toHaveBeenCalledExactlyOnceWith("16", "editor-scope");
  expect(actions.readPublication).not.toHaveBeenCalled();
  expect(actions.startPublication).toHaveBeenCalledOnce();
});

it.each(["network_error", "json_parse_error", "unknown_error"])("reconciles a lost API reply mapped to %s only by reading", async errorCode => {
  // Arrange
  vi.mocked(actions.startPublication).mockResolvedValueOnce({ result: Result.error("Lost response", undefined, errorCode), stale: undefined });
  const editor = session();
  const { result } = await openRun(editor);
  // Act
  await act(() => result.current.publish());
  await act(async () => { await result.current.retry(); await result.current.publish(); });
  // Assert
  expect(editor.interrupt).toHaveBeenCalledWith(expect.objectContaining({ reason: "unavailable" }));
  expect(actions.readHead).toHaveBeenCalledExactlyOnceWith("16", "editor-scope");
  expect(actions.readPublication).not.toHaveBeenCalled();
  expect(actions.startPublication).toHaveBeenCalledOnce();
});

it.each([undefined, null, "a".repeat(64), "b".repeat(64)])("matches the optional zero-version receipt baseline %s", async baselineToken => {
  // Arrange
  const saved = { ...head, version: "0", baselineToken: "a".repeat(64) };
  const editor = session([], saved);
  const check = { ...completed, draftVersion: "0", baselineToken: saved.baselineToken };
  vi.mocked(actions.startCheck).mockResolvedValueOnce(Result.success({ ...check, mode: "check", status: "checking" }));
  vi.mocked(actions.readChecks).mockResolvedValueOnce(Result.success({ ...check, contentHash: head.contentHash, findings: [], outcome: "pass" }));
  vi.mocked(actions.readComparison).mockResolvedValue(Result.success({ eTag: '"0"', baselineToken: saved.baselineToken, publishedNumber: 1, changes: [] }));
  vi.mocked(actions.startPublication).mockResolvedValueOnce({ result: Result.success({ ...check, baselineToken }), stale: undefined });
  const { result } = await openRun(editor);
  // Act
  await act(() => result.current.publish());
  // Assert
  expect(result.current.watch).toBe(baselineToken?.startsWith("b") ? null : completed.id);
  expect(actions.startPublication).toHaveBeenCalledOnce();
});

it("offers to watch the existing operation after a conflict and reads its terminal resource", async () => {
  // Arrange
  const editor = session();
  vi.mocked(actions.startPublication).mockResolvedValue({
    stale: undefined,
    result: Result.error(
      "Already publishing",
      undefined,
      "publication_in_progress",
      { statusCode: 409, existingId: "42" },
    ),
  });
  vi.mocked(actions.readPublication).mockResolvedValue(
    Result.success({...completed, draftVersion:"6",outcome:"published"}),
  );
  vi.mocked(actions.readHead).mockResolvedValueOnce(Result.success({...head,version:"8"}));
  const { result } = renderHook(() => usePublication(editor));
  await waitFor(() => expect(result.current.busy).toBe(false));
  // Act
  await act(() => result.current.publish());
  // Assert
  expect(result.current.conflict).toBe("42");
  expect(actions.readPublication).not.toHaveBeenCalled();
  act(() => result.current.watchConflict());
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(actions.readPublication).toHaveBeenCalledWith("16", "42","editor-scope");
  expect(result.current.publication?.status).toBe("completed");
  expect(result.current.step).toBe("competing");
  expect(editor.close).not.toHaveBeenCalled();
  expect(editor.published).not.toHaveBeenCalled();
});

it.each([undefined, 429, 503])("retries the same active GET after transient %s and retries only draft refresh after completion", async statusCode => {
  const editor = session();
  vi.mocked(actions.startPublication).mockResolvedValueOnce({stale:undefined,result:Result.success(queued)});
  vi.mocked(actions.readPublication).mockResolvedValueOnce(Result.error("Progress unavailable", undefined, undefined, {statusCode}))
    .mockResolvedValueOnce(Result.success(completed));
  vi.mocked(actions.readHead).mockResolvedValueOnce(Result.error("Refresh unavailable")).mockResolvedValueOnce(Result.success(head));
  const { result } = renderHook(() => usePublication(editor));
  await waitFor(() => expect(result.current.busy).toBe(false));
  await act(() => result.current.publish());
  await act(async () => {document.dispatchEvent(new Event("visibilitychange"));});
  expect(result.current).toMatchObject({error:"Progress unavailable", watch:"42", locked:true, step:"publish"});
  await act(async () => {await result.current.retry();});
  expect(result.current).toMatchObject({error:"Refresh unavailable", publication:{status:"completed"}, step:"publish", locked:true});
  await act(async () => {await result.current.retry();});
  expect(result.current).toMatchObject({step:"publish", publication:{status:"completed"}, error:""});
  expect(vi.mocked(actions.readPublication).mock.calls).toEqual([["16","42","editor-scope"],["16","42","editor-scope"]]);
  expect(actions.startPublication).toHaveBeenCalledOnce();
  expect(actions.readChecks).toHaveBeenCalledOnce();
  expect(actions.readHead).toHaveBeenCalledTimes(2);
});

it("hands a stale reviewed draft to the existing save conflict dialog", async () => {
  // Arrange
  const editor = session();
  vi.mocked(actions.startPublication).mockResolvedValue({
    stale: { ...head, version: "8", contentHash: "remote" },
    result: Result.error("Precondition failed"),
  });
  const { result } = renderHook(() => usePublication(editor));
  await waitFor(() => expect(result.current.busy).toBe(false));
  // Act
  await act(() => result.current.publish());
  // Assert
  expect(editor.controller.serverMoved).toBe(true);
  expect(editor.close).toHaveBeenCalledOnce();
  expect(actions.readPublication).not.toHaveBeenCalled();
});
