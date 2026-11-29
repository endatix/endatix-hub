import {beforeEach,expect,it,vi} from "vitest";
import {waitFor} from "@testing-library/react";
import {Result} from "@/lib/result";
import type {FormCheckFinding,FormPublicationCheck} from "@/lib/endatix-api/forms/types";
import {PublicationFlow} from "../publication-flow";
import {groupFindings} from "../finding-groups";
import * as api from "../publication.action";
import {head,queued,session} from "./publication-fixture";

vi.mock("../publication.action",()=>({readChecks:vi.fn(),readComparison:vi.fn(),startPublication:vi.fn(),
  latestCheck:vi.fn(),startCheck:vi.fn(),readHead:vi.fn()}));
const old:FormCheckFinding={key:"export/key",code:"export/name-collision",origin:"server",severity:"warning",
  blocking:false,requiresAck:true,message:"Original explanation",reviewToken:"a".repeat(64),path:{}};
const changed={...old,message:"Changed explanation",reviewToken:"b".repeat(64)};
function report(id:string,finding:FormCheckFinding):FormPublicationCheck {
  return {...queued,id,mode:"check",status:"checked",findings:{draftVersion:head.version,contentHash:head.contentHash,outcome:"warn",findings:[finding]}};
}
beforeEach(()=>{
  localStorage.clear();
  vi.mocked(api.latestCheck).mockResolvedValue(Result.success(report("18",old)));
  vi.mocked(api.startCheck).mockResolvedValue(Result.success(report("18",old)));
  vi.mocked(api.readChecks).mockResolvedValue(Result.success({draftVersion:head.version,contentHash:head.contentHash,outcome:"pass",findings:[]}));
  vi.mocked(api.readComparison).mockResolvedValue(Result.success({publishedNumber:1,changes:[],eTag:'"7"'}));
  vi.mocked(api.startPublication).mockResolvedValue({stale:undefined,result:Result.success(queued)});
});
async function tab(){
  const flow=new PublicationFlow(session()),stop=flow.open();
  await waitFor(()=>expect(flow.snapshot()).toMatchObject({busy:false,findings:[old]}));
  return {flow,stop};
}
it.each(["failed","refused"] as const)("stops an early click when a mandatory check becomes %s during comparison",async status=>{
  // Arrange
  const checking={...report("18",old),status:"checking" as const,findings:undefined};
  vi.mocked(api.latestCheck).mockResolvedValue(Result.success(checking));
  vi.mocked(api.startCheck).mockResolvedValue(Result.success(checking));
  const flow=new PublicationFlow(session()),stop=flow.open();
  await waitFor(()=>expect(flow.snapshot()).toMatchObject({busy:false,check:{id:"18"}}));
  const comparison=Promise.withResolvers<Awaited<ReturnType<typeof api.readComparison>>>();
  vi.mocked(api.readComparison).mockReturnValueOnce(comparison.promise);
  // Act
  const sending=flow.actions.publish();
  flow.checks.receive(Result.success({...report("18",{...old,blocking:true,requiresAck:false}),status}));
  comparison.resolve(Result.success({publishedNumber:1,changes:[],eTag:'"7"'}));
  await sending;
  // Assert
  expect(api.startPublication).not.toHaveBeenCalled();
  stop();
});
it.each([false,true])("cannot overwrite another tab's newer pair with a first stale click (withdrawn: %s)",async withdrawn=>{
  // Arrange
  const a=await tab(),b=await tab();
  await a.flow.checks.observe(async()=>Result.success(report("19",changed)));
  a.flow.actions.acknowledge(groupFindings([changed])[0],true);
  if (withdrawn) a.flow.actions.acknowledge(groupFindings([changed])[0],false);
  // Act & Assert
  b.flow.actions.acknowledge(groupFindings([old])[0],true);
  await b.flow.actions.publish();
  expect(api.startPublication).not.toHaveBeenCalled();
  if (withdrawn) a.flow.actions.acknowledge(groupFindings([changed])[0],true);
  await a.flow.actions.publish();
  expect(api.startPublication).toHaveBeenCalledExactlyOnceWith("16",expect.anything(),
    expect.objectContaining({acknowledgedFindingProofs:[{key:changed.key,reviewToken:changed.reviewToken}]}));
  a.stop();b.stop();
});

it("keeps a same-attempt mandatory blocker visible alongside refusal warnings",async()=>{
  // Arrange
  const {flow,stop}=await tab();
  flow.actions.acknowledge(groupFindings([old])[0],true);
  await flow.actions.publish();
  flow.receive(Result.success({...queued,status:"refused",findings:report("42",changed).findings}));
  flow.actions.acknowledge(groupFindings([changed])[0],true);
  // Act
  const blocker={...old,key:"mandatory",blocking:true,requiresAck:false};
  await flow.checks.observe(async()=>Result.success({...report("18",blocker),status:"refused"}));
  await flow.actions.publish();
  // Assert
  expect(flow.snapshot().findings).toContainEqual(blocker);
  expect(api.startPublication).toHaveBeenCalledOnce();
  stop();
});

it("does not replace a withdrawn newer token with a stale first selection",async()=>{
  // Arrange
  const a=await tab(),b=await tab();
  await a.flow.checks.observe(async()=>Result.success(report("19",changed)));
  const newer=groupFindings([changed])[0];
  a.flow.actions.acknowledge(newer,true);
  a.flow.actions.acknowledge(newer,false);
  // Act
  b.flow.actions.acknowledge(groupFindings([old])[0],true);
  await b.flow.actions.publish();
  // Assert: withdrawal is not consent, but the reviewed current token can be selected again.
  expect(api.startPublication).not.toHaveBeenCalled();
  a.flow.actions.acknowledge(newer,true);
  await a.flow.actions.publish();
  expect(api.startPublication).toHaveBeenCalledOnce();
  a.stop();b.stop();
});

it("revokes restored consent when the first report after reload already differs",async()=>{
  // Arrange
  const peer=await tab();peer.flow.actions.acknowledge(groupFindings([old])[0],true);
  vi.mocked(api.latestCheck).mockResolvedValue(Result.success(report("19",changed)));
  vi.mocked(api.startCheck).mockResolvedValue(Result.success(report("19",changed)));
  const reloaded=new PublicationFlow(session()),stop=reloaded.open();
  // Act
  await waitFor(()=>expect(reloaded.snapshot().findings).toEqual([changed]));
  await peer.flow.actions.publish();
  // Assert
  expect(api.startPublication).not.toHaveBeenCalled();
  expect(reloaded.snapshot().remembered).not.toContain(old.key);
  stop();peer.stop();
});
it("does not send an obsolete warning key after another tab receives a changed report",async()=>{
  // Arrange
  const a=await tab();
  a.flow.actions.acknowledge(groupFindings([old])[0],true);
  const b=await tab();
  try {
    expect(b.flow.snapshot().remembered).toContain(old.key);
    // Act: hold the final comparison while the other tab receives the newer report.
    const comparison=Promise.withResolvers<Awaited<ReturnType<typeof api.readComparison>>>();
    vi.mocked(api.readComparison).mockReturnValueOnce(comparison.promise);
    const submitting=b.flow.actions.publish();
    await a.flow.checks.observe(async()=>Result.success(report("19",changed)));
    expect(a.flow.snapshot().remembered).not.toContain(old.key);
    expect(b.flow.snapshot().remembered).toContain(old.key); // no storage event delivered
    comparison.resolve(Result.success({publishedNumber:1,changes:[],eTag:'"7"'}));
    await submitting;
    // Assert
    expect(vi.mocked(api.startPublication).mock.calls.flatMap(([, , request])=>request.acknowledgedFindings)).not.toContain(old.key);
    expect(api.startPublication).not.toHaveBeenCalled();
  } finally {a.stop();b.stop();}
});

it("keeps a delayed old report and its checkbox from writing over the new review",async()=>{
  // Arrange
  const a=await tab(), b=await tab();
  const acknowledge=(flow:PublicationFlow,finding:FormCheckFinding,value:boolean)=>
    flow.actions.acknowledge(groupFindings([finding])[0],value);
  try {
    acknowledge(b.flow,old,true);
    const delayed=Promise.withResolvers<Awaited<ReturnType<typeof api.latestCheck>>>();
    const reading=b.flow.checks.observe(()=>delayed.promise);
    // Act: change, approve, revoke, then deliver an older read and interact in that tab.
    await a.flow.checks.observe(async()=>Result.success(report("20",changed)));
    acknowledge(a.flow,changed,true);
    acknowledge(a.flow,changed,false);
    delayed.resolve(Result.success(report("19",old)));
    await reading;
    acknowledge(b.flow,old,true);
    // Assert: old content cannot be sent; an explicit new review can.
    expect(b.flow.snapshot().remembered).not.toContain(old.key);
    await b.flow.actions.publish();
    expect(api.startPublication).not.toHaveBeenCalled();
    acknowledge(a.flow,changed,true);
    acknowledge(b.flow,old,false);
    await a.flow.actions.publish();
    expect(api.startPublication).toHaveBeenCalledExactlyOnceWith("16",expect.anything(),
      expect.objectContaining({acknowledgedFindings:[],acknowledgedFindingProofs:[{key:changed.key,reviewToken:changed.reviewToken}]}));
  } finally {a.stop();b.stop();}
});

it("rechecks the same report ID without granting the replacement token to a prior selection",async()=>{
  // Arrange
  const {flow,stop}=await tab();
  const approve=(f:FormCheckFinding)=>flow.actions.acknowledge(groupFindings([f])[0],true);
  approve(old);
  // Act: another first read completes out of order, then a fresh read returns the same ID.
  const delayed=Promise.withResolvers<Awaited<ReturnType<typeof api.latestCheck>>>();
  const earlier=flow.checks.observe(()=>delayed.promise);
  await flow.checks.observe(async()=>Result.success(report("18",changed)));
  delayed.resolve(Result.success(report("17",old)));await earlier;
  await flow.checks.observe(async()=>Result.success(report("18",changed)));
  // Assert
  approve(old);await flow.actions.publish();
  expect(api.startPublication).not.toHaveBeenCalled();
  approve(changed);await flow.actions.publish();
  expect(api.startPublication).toHaveBeenCalledExactlyOnceWith("16",expect.anything(),
    expect.objectContaining({acknowledgedFindings:[],acknowledgedFindingProofs:[{key:changed.key,reviewToken:changed.reviewToken}]}));
  stop();
});

it.each([false,true])("never acquires a replacement proof through a failed storage write (reload: %s)",async reload=>{
  // Arrange
  const a=await tab();a.flow.actions.acknowledge(groupFindings([old])[0],true);
  const b=await tab();
  vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new DOMException("Full","QuotaExceededError");});
  // Act
  await a.flow.checks.observe(async()=>Result.success(report("19",changed)));
  a.flow.actions.acknowledge(groupFindings([changed])[0],true);
  await a.flow.actions.publish();
  const candidate=reload?await tab():b;
  await candidate.flow.actions.publish();
  // Assert
  expect(api.startPublication).not.toHaveBeenCalled();
  candidate.stop();a.stop();b.stop();
});
