import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { FormCheckFinding, FormPublicationCheck } from "@/lib/endatix-api/forms/types";
import { DraftAutosave } from "@/lib/survey-features/draft-autosave/controller";
import { Result } from "@/lib/result";
import { PublishDialog } from "../ui/publish-dialog";
import exportNameFindings from "./fixtures/export-name-findings.json";
import * as actions from "../publication.action";

vi.mock("../publication.action", () => ({
  readChecks:vi.fn(),readComparison:vi.fn(),readHead:vi.fn(),latestCheck:vi.fn(),startCheck:vi.fn(),
  readCheck:vi.fn(),readPublication:vi.fn(),startPublication:vi.fn(),
}));
const head = {version:"7",jsonData:"{}",contentHash:"abc",activeNumber:2,recordsSinceSnapshot:0,hasUnpublishedChanges:true};
const waiting:FormPublicationCheck = {id:"11",mode:"check",draftVersion:"7",formId:"12",status:"checking",requestedAt:"2026-11-28"};
const report = {draftVersion:"7",contentHash:"abc",outcome:"warn" as const,findings:[]};
const warnings = (exportNameFindings as FormCheckFinding[]).map((f,i)=>({...f,reviewToken:`v3:opaque/${i}+!`}));
const proofs = warnings.map(({key,reviewToken})=>({key,reviewToken}));
function sheet(firstReview?: Parameters<typeof PublishDialog>[0]["firstReview"],parkedNote?:string) {
  const controller = new DraftAutosave(DraftAutosave.empty(head),{sessionId:"a",persist:vi.fn(),send:vi.fn(),change:vi.fn(),load:vi.fn(),online:()=>true});
  const reveal = vi.fn();
  const props = {firstReview,parkedNote,controller,name:"Expense intake",head,formId:"12",scope:"author",local:[],interrupt:vi.fn(),published:vi.fn(),close:vi.fn(),jumpTo:(finding:FormCheckFinding) => () => reveal(finding),finishJump:()=>false,resumeReview:vi.fn(),parked:false};
  return {props,reveal,...render(<PublishDialog {...props}/>)};
}
beforeEach(() => {
  localStorage.clear();
  vi.mocked(actions.readChecks).mockResolvedValue(Result.success({...report,findings:[]}));
  vi.mocked(actions.readComparison).mockResolvedValue(Result.success({publishedNumber:2,changes:[],eTag:'"7"'}));
  vi.mocked(actions.latestCheck).mockResolvedValue(Result.error("Absent",undefined,undefined,{statusCode:404}));
  vi.mocked(actions.startCheck).mockResolvedValue(Result.success(waiting));
  vi.mocked(actions.readHead).mockResolvedValue(Result.success(head));
});
const button = (name:string) => screen.getByRole<HTMLButtonElement>("button",{name});
const tick = () => fireEvent(document,new Event("visibilitychange"));

it("keeps the unsubmitted note accessible if the fresh comparison fails after returning", async()=>{
  // Arrange & Act
  vi.mocked(actions.readComparison).mockResolvedValueOnce(Result.error("Comparison unavailable"));
  sheet(undefined,"Explain this change");
  const note = await screen.findByRole<HTMLTextAreaElement>("textbox",{name:"Your unsubmitted note"});
  // Assert & retry: only a fresh comparison exposes the publish action.
  expect(note.value).toBe("Explain this change");
  expect(screen.queryByRole("button",{name:"Publish"})).toBeNull();
  fireEvent.click(button("Review again"));
  await screen.findByRole("button",{name:"Publish"});
  expect(screen.getByRole<HTMLTextAreaElement>("textbox",{name:"Note (optional)"}).value).toBe(note.value);
  expect(actions.startPublication).not.toHaveBeenCalled();
});

it("keeps an older competing operation separate from the review that was not submitted", async () => {
  // Arrange
  vi.mocked(actions.startPublication).mockResolvedValueOnce({stale:undefined,result:Result.error("Busy",undefined,undefined,{statusCode:409,existingId:"42"})});
  const other = {...waiting,id:"42",mode:"publish" as const,draftVersion:"6"};
  vi.mocked(actions.readPublication).mockResolvedValueOnce(Result.success({...other,status:"committing"}));
  const run = sheet();
  await waitFor(()=>expect(button("Publish").disabled).toBe(false));
  fireEvent.click(button("+ Add a note"));
  fireEvent.change(screen.getByRole("textbox"),{target:{value:"Only for draft 7"}});
  // Act
  fireEvent.click(button("Publish"));
  fireEvent.click(await screen.findByRole("button",{name:"Watch it"}));
  tick();
  // Assert
  await screen.findByText(/Watching draft 6/);
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByText(/What changed since/)).toBeNull();
  vi.mocked(actions.readPublication).mockResolvedValueOnce(Result.success({...other,status:"refused"}));
  tick();
  await screen.findByText("Refused");
  expect(screen.queryByRole("button",{name:"Publish anyway"})).toBeNull();
  fireEvent.click(button("Return to my review"));
  expect(run.props.resumeReview).toHaveBeenCalledWith("Only for draft 7");
  expect(actions.startPublication).toHaveBeenCalledOnce();
});

it("keeps only equivalent member approvals after a refusal and sends the new pairs only after a tick",async()=>{
  // Arrange
  const [one,two]=warnings.map(f=>({...f,group:null}));
  const altered={...two,reviewToken:"e".repeat(64),message:"Changed format"};
  const extra={...one,key:"extra-format",reviewToken:"d".repeat(64),message:"New format"};
  const op={...waiting,id:"23",mode:"publish" as const,status:"queued" as const};
  vi.mocked(actions.startCheck).mockResolvedValue(Result.success({...waiting,status:"checked",findings:{...report,findings:[one,two]}}));
  vi.mocked(actions.startPublication).mockResolvedValue({result:Result.success(op),stale:undefined});
  sheet(undefined,"Keep note");
  for(const checkbox of await screen.findAllByRole("checkbox")) fireEvent.click(checkbox);
  fireEvent.click(button("Publish"));await screen.findByRole("status",{name:"Publication progress"});
  // Act
  vi.mocked(actions.readPublication).mockResolvedValue(Result.success({...op,status:"refused",findings:{...report,findings:[one,altered,extra]}}));
  tick();await screen.findByText("Nothing was published yet");
  // Assert
  const boxes=screen.getAllByRole("checkbox");
  expect(boxes.map(box=>box.getAttribute("aria-checked"))).toEqual(["true","false","false"]);
  fireEvent.click(boxes[1]);fireEvent.click(boxes[2]);
  expect(actions.startPublication).toHaveBeenCalledOnce();
  fireEvent.click(button("Publish anyway"));
  await waitFor(()=>expect(actions.startPublication).toHaveBeenLastCalledWith("12",expect.objectContaining({version:"7"}),{
    note:"Keep note",partials:{policy:"keep_all"},acknowledgedFindings:[],
    acknowledgedFindingProofs:[one,altered,extra].map(({key,reviewToken})=>({key,reviewToken})),
  }));
});

it("stops the unanswered check indicator when the admitted publication starts committing", async () => {
  // Arrange
  const publication = {...waiting,mode:"publish" as const,id:"22",status:"checking" as const};
  vi.mocked(actions.startPublication).mockResolvedValueOnce({stale:undefined,result:Result.success(publication)});
  vi.mocked(actions.readPublication).mockResolvedValueOnce(Result.success({...publication,status:"committing"}));
  sheet();
  await waitFor(()=>expect(button("Publish").disabled).toBe(false));
  // Act
  fireEvent.click(button("Publish"));
  await screen.findByRole("status",{name:"Publication progress"});
  tick();
  await screen.findByText("Publishing…");
  // Assert
  expect(screen.queryByText(/Export names · Checking/)).toBeNull();
  expect(screen.queryByText(/Export names · Checked/)).toBeNull();
  expect(screen.getByText("Export names · No separate result reported")).toBeTruthy();
  vi.mocked(actions.readPublication).mockResolvedValueOnce(Result.success({...publication,status:"failed"}));
  tick();
  await screen.findByText("Publication stopped before commit.");
});

it.each([["published", 10], ["unchanged", 3]] as const)(
  "shows no projected number before a %s receipt when v3 is live and v9 was reserved",
  async (outcome, definitionNumber) => {
    // Arrange: hidden reservations do not appear in the comparison.
    vi.mocked(actions.readComparison).mockResolvedValue(Result.success({publishedNumber:3, changes:[], eTag:'"7"'}));
    const queued = {...waiting, mode:"publish" as const, id:"22", status:"committing" as const, definitionNumber:9};
    vi.mocked(actions.startPublication).mockResolvedValueOnce({result:Result.success(queued), stale:undefined});
    const {props} = sheet();
    // Act
    await screen.findByText("The next version goes live for new respondents. v3 stays in history.");
    fireEvent.click(button("Publish"));
    await screen.findByText(/next version live/i);
    // Assert
    expect(screen.queryByText(/v\d+ live/i)).toBeNull();
    vi.mocked(actions.readPublication).mockResolvedValueOnce(Result.success({...queued, status:"completed", outcome, definitionNumber,definitionId:"123"}));
    tick();
    await waitFor(() => expect(props.published).toHaveBeenCalledWith(
      outcome==="unchanged" ? `No new version · draft matched v${definitionNumber}` : `Published v${definitionNumber}`));
  },
);

it("waits for a matching admission before showing publication progress", async () => {
  // Arrange
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof actions.startPublication>>>();
  vi.mocked(actions.startPublication).mockReturnValueOnce(pending.promise);
  sheet();
  await waitFor(() => expect(button("Publish").disabled).toBe(false));
  // Act
  fireEvent.click(button("Publish"));
  // Assert
  await screen.findByText("Submitting publication request…");
  expect(screen.queryByText(/Next version live/i)).toBeNull();
  await act(async () => pending.resolve({ result: Result.success({ ...waiting, mode: "publish", status: "queued" }), stale: undefined }));
  await screen.findByText(/Next version live/i);
});

it("reviews the refused creation receipt and retries its exact version with the individual keys", async () => {
  // Arrange
  const settled = vi.fn();
  vi.mocked(actions.startCheck).mockResolvedValue(Result.success({...waiting,status:"checked",findings:{...report,findings:warnings}}));
  vi.mocked(actions.startPublication).mockResolvedValue({stale:undefined,result:Result.success({...waiting,mode:"publish",status:"queued",id:"22"})});
  // Act
  sheet({version:"7",operationId:"21",findings:warnings,settled});
  const group = await screen.findByRole("checkbox");
  expect(button("Publish").disabled).toBe(true);
  expect(actions.startPublication).not.toHaveBeenCalled();
  fireEvent.click(group);
  fireEvent.click(button("Publish"));
  // Assert
  await waitFor(() => expect(settled).toHaveBeenCalledWith({kind:"watch",operationId:"22"}));
  expect(actions.startPublication).toHaveBeenCalledExactlyOnceWith("12",{version:"7",scope:"author"},{
    acknowledgedFindings:[],acknowledgedFindingProofs:proofs,partials:{policy:"keep_all"},note:undefined,
  });
});

it.each(["check-only","synchronous"])("requires a current token and a fresh tick after a tokenless %s report",async source=>{
  // Arrange
  const previous={...warnings[0],reviewToken:undefined};
  const check={...waiting,status:"checked" as const,findings:{...report,findings:[previous]}};
  if(source==="check-only"){
    vi.mocked(actions.startCheck).mockResolvedValueOnce(Result.success(check)).mockResolvedValueOnce(
      Result.success({...check,findings:{...report,findings:[warnings[0]]}}));
  }else{
    vi.mocked(actions.startCheck).mockResolvedValue(Result.success({...check,findings:report}));
    vi.mocked(actions.readChecks).mockResolvedValueOnce(Result.success(check.findings))
      .mockResolvedValueOnce(Result.success({...report,findings:[warnings[0]]}));
  }
  sheet();
  // Act
  await screen.findByText(/Choose Review again to get a current warning/);
  expect(screen.getByRole("checkbox").hasAttribute("disabled")).toBe(true);
  fireEvent.click(button("Review again"));
  await waitFor(()=>expect(screen.getByRole("checkbox").hasAttribute("disabled")).toBe(false));
  // Assert
  expect(button("Publish").disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox"));
  expect(button("Publish").disabled).toBe(false);
  expect(actions.startPublication).not.toHaveBeenCalled();
});

it.each(["ordinary","creation"])("keeps a %s refusal in the open review with the note and requires another click",async path=>{
  // Arrange
  const first=path==="creation" ? {version:"7",operationId:"21",findings:warnings,settled:vi.fn()} : undefined;
  const checked={...waiting,status:"checked" as const,findings:{...report,findings:warnings}};
  const operation={...waiting,mode:"publish" as const,status:"queued" as const,id:"22"};
  vi.mocked(actions.startCheck).mockResolvedValue(Result.success(checked));
  vi.mocked(actions.startPublication).mockResolvedValueOnce({stale:undefined,result:Result.success(operation)});
  const {props}=sheet(first,"Keep the changelog note");
  fireEvent.click(await screen.findByRole("checkbox"));
  // Act
  fireEvent.click(button("Publish"));
  await waitFor(()=>expect(actions.startPublication).toHaveBeenCalledOnce());
  const revised=warnings.map(f=>({...f,message:f.message+" Affected format changed.",reviewToken:"f".repeat(64)}));
  vi.mocked(actions.readPublication).mockResolvedValue(Result.success({...operation,status:"refused",findings:{...report,findings:revised}}));
  await act(async()=>{tick();});
  // Assert
  await screen.findByText("Nothing was published yet");
  expect(props.close).not.toHaveBeenCalled();
  expect(screen.getByRole<HTMLTextAreaElement>("textbox",{name:"Note (optional)"}).value).toBe("Keep the changelog note");
  expect(button("Publish anyway").disabled).toBe(true);
  expect(actions.startPublication).toHaveBeenCalledOnce();
});

it.each([true,false])("requires explicit skip consent only for a warning-class incomplete check (blocking: %s)", async blocking => {
  // Arrange
  const finding = {...warnings[0],group:null,key:"export/check-incomplete:limit",code:"export/check-incomplete",blocking,requiresAck:!blocking};
  vi.mocked(actions.startCheck).mockResolvedValue(Result.success({...waiting,status:blocking ? "refused" : "checked",findings:{...report,findings:[finding]}}));
  // Act
  sheet();
  await screen.findByText(/Export names · Could not complete check/);
  // Assert
  expect(button("Publish").disabled).toBe(true);
  const skip = screen.queryByRole("checkbox",{name:"Publish without the export-name check"});
  if (blocking) expect(skip).toBeNull();
  else {
    fireEvent.click(skip!);
    expect(button("Publish").disabled).toBe(false);
    fireEvent.click(button("Review again"));
    await waitFor(() => expect(actions.startCheck).toHaveBeenLastCalledWith("12",expect.objectContaining({version:"7"}),true));
    expect(button("Publish").disabled).toBe(true);
  }
});

it.each(["comparison", "admission"])("footer review after %s failure renews only incomplete-check consent", async failure => {
  // Arrange: both runs return the same skip key and the same ordinary warning group.
  const incomplete = {...warnings[0], group:null, code:"export/check-incomplete", key:"export/check-incomplete:MaxColumns"};
  const findings = [...warnings, incomplete];
  vi.mocked(actions.latestCheck).mockResolvedValue(Result.success({...waiting, status:"checked", findings:{...report, findings}}));
  vi.mocked(actions.startCheck).mockResolvedValue(Result.success({...waiting, status:"checked", findings:{...report, findings}}));
  sheet();
  const skip = () => screen.getByRole("checkbox", {name:"Publish without the export-name check"});
  const group = () => screen.getByRole("checkbox", {name:"I reviewed this warning and want to publish anyway"});
  await screen.findByText(/Export names · Could not complete check/);
  fireEvent.click(group());
  fireEvent.click(skip());
  expect(button("Publish").disabled).toBe(false);
  const message = "Temporarily unavailable";
  const error = Result.error<never>(message);
  if (failure === "comparison") vi.mocked(actions.readComparison).mockResolvedValueOnce(error);
  else vi.mocked(actions.startPublication).mockResolvedValueOnce({result:error, stale:undefined});

  // Act: both review buttons exist; only the footer retries preparation.
  fireEvent.click(button("Publish"));
  await screen.findByText(message);
  const footer = button("Cancel").parentElement!;
  fireEvent.click(within(footer).getByRole("button", {name:"Review again"}));
  await screen.findByText(/Export names · Could not complete check/);

  // Assert
  expect(actions.startCheck).toHaveBeenLastCalledWith("12",expect.objectContaining({version:"7"}),true);
  expect(group().getAttribute("aria-checked")).toBe("true");
  expect(skip().getAttribute("aria-checked")).toBe("false");
  expect(button("Publish").disabled).toBe(true);
  expect(actions.startPublication).toHaveBeenCalledTimes(failure === "comparison" ? 0 : 1);
  fireEvent.click(skip());
  await waitFor(() => expect(button("Publish").disabled).toBe(false));
});

it("requires fresh skip consent when another editor starts a new attempt with the same incomplete finding", async () => {
  // Arrange
  const incomplete = {...warnings[0], group:null, code:"export/check-incomplete", key:"export/check-incomplete:MaxColumns"};
  const previous = {...waiting, status:"checked" as const, findings:{...report, findings:[incomplete]}};
  vi.mocked(actions.startCheck).mockResolvedValue(Result.success(previous));
  sheet();
  const consent = await screen.findByRole("checkbox",{name:"Publish without the export-name check"});
  fireEvent.click(consent);
  // Act
  vi.mocked(actions.latestCheck).mockResolvedValue(Result.success({...previous, id:"20"}));
  fireEvent.click(button("Publish"));
  // Assert
  await waitFor(() => expect(consent.getAttribute("aria-checked")).toBe("false"));
  expect(button("Publish").disabled).toBe(true);
  expect(actions.startPublication).not.toHaveBeenCalled();
});

it("does not carry incomplete-check consent through reconnect", async () => {
  const finding = {...warnings[0], group:null, code:"export/check-incomplete", key:"export/check-incomplete:MaxColumns"};
  const attempt = {...waiting, status:"checked" as const, findings:{...report, findings:[finding]}};
  vi.mocked(actions.startCheck).mockResolvedValueOnce(Result.success(attempt))
    .mockResolvedValueOnce(Result.success({...attempt, id:"23"}));
  sheet();
  const consent = await screen.findByRole("checkbox",{name:"Publish without the export-name check"});
  fireEvent.click(consent);
  fireEvent(window,new Event("offline"));
  fireEvent(window,new Event("online"));
  await screen.findByText(/Export names · Could not complete check/);
  expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("false");
  expect(button("Publish").disabled).toBe(true);
});

it("shows late group members in place, preserves the note while parked and sends only the seven individual keys", async () => {
  const run = sheet();
  await waitFor(() => expect(button("Publish").disabled).toBe(false));
  expect(screen.getByRole("dialog",{name:"Publish changes"})).toBeTruthy();
  expect(screen.queryByRole("button",{name:"Next"})).toBeNull();
  fireEvent.click(screen.getByText("+ Add a note"));
  fireEvent.change(screen.getByRole("textbox"),{target:{value:"Ready"}});
  vi.mocked(actions.readCheck).mockResolvedValue(Result.success({...waiting,status:"checked",findings:{...report,findings:warnings}}));
  tick();
  await screen.findByRole("checkbox");
  expect(button("Publish").disabled).toBe(true);
  fireEvent.click(button("Review details"));
  expect(screen.getByText(/Rename the question before collecting responses/)).toBeTruthy();
  expect(screen.getByText("7 export formats to review")).toBeTruthy();
  expect(screen.queryByText(warnings[0].message)).toBeNull();
  expect(screen.getByText(/first exported row/)).toBeTruthy();
  fireEvent.click(button("Individual findings (7)"));
  for (const finding of warnings) expect(screen.getByText(finding.message)).toBeTruthy();
  expect(screen.getByText("CSV · duplicate “Id”")).toBeTruthy();
  expect(screen.getByText("csv · possible duplicate “Id”")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:/What changed since/}));
  fireEvent.mouseDown(screen.getByRole("tab",{name:"JSON"}),{button:0});
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(button("Go to question"));
  expect(run.reveal).toHaveBeenCalledWith(warnings[0]);
  run.rerender(<PublishDialog {...run.props} parked/>);
  expect(screen.queryByRole("dialog")).toBeNull();
  run.rerender(<PublishDialog {...run.props}/>);
  expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe("Ready");
  expect(button("Hide details").getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByRole("tab",{name:"JSON"}).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("true");
  vi.mocked(actions.startPublication).mockResolvedValue({stale:undefined,result:Result.success({...waiting,mode:"publish",id:"22",status:"queued"})});
  fireEvent.click(button("Publish"));
  await waitFor(() => expect(actions.startPublication).toHaveBeenCalledWith("12",expect.objectContaining({version:"7",scope:"author"}),{
    partials:{policy:"keep_all"},acknowledgedFindings:[],acknowledgedFindingProofs:proofs,note:"Ready",
  }));
});

it("accepts a click during checking and returns a publish refusal to the same sheet", async () => {
  const {props} = sheet();
  const accepted = {...waiting,mode:"publish" as const,id:"22",status:"queued" as const};
  vi.mocked(actions.startPublication).mockResolvedValue({stale:undefined,result:Result.success(accepted)});
  vi.mocked(actions.readPublication).mockResolvedValueOnce(Result.success({...accepted,status:"refused",findings:{...report,findings:warnings}}));
  await waitFor(() => expect(button("Publish").disabled).toBe(false));
  const comparison = Promise.withResolvers<Awaited<ReturnType<typeof actions.readComparison>>>();
  vi.mocked(actions.readComparison).mockReturnValueOnce(comparison.promise);
  fireEvent.click(screen.getByRole("button",{name:/What changed since/}));
  fireEvent.mouseDown(screen.getByRole("tab",{name:"JSON"}),{button:0});
  fireEvent.click(button("+ Add a note"));
  fireEvent.change(screen.getByRole("textbox"),{target:{value:"Reviewed version 7"}});
  fireEvent.click(button("Publish"));
  vi.mocked(actions.readCheck).mockResolvedValueOnce(Result.success({...waiting,status:"checked",findings:{...report,findings:warnings}}));
  tick();
  await screen.findByRole("checkbox");
  expect(button("Go to question").disabled).toBe(true);
  await act(async () => comparison.resolve(Result.success({publishedNumber:2,changes:[],eTag:'"7"'})));
  await waitFor(() => expect(screen.queryByRole("button",{name:"Cancel"})).toBeNull());
  expect(actions.startPublication).toHaveBeenCalledWith("12",expect.anything(),expect.objectContaining({acknowledgedFindings:[]}));
  expect(screen.getByRole("tab",{name:"JSON"}).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole<HTMLTextAreaElement>("textbox").readOnly).toBe(true);
  tick();
  await screen.findByText("Nothing was published yet");
  expect(screen.getByRole("tab",{name:"JSON"}).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe("Reviewed version 7");
  expect(button("Publish anyway").disabled).toBe(true);
  expect(props.close).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(button("Publish anyway"));
  await waitFor(() => expect(actions.startPublication).toHaveBeenCalledTimes(2));
  vi.mocked(actions.readPublication).mockResolvedValueOnce(Result.success({...accepted,status:"completed",outcome:"published",definitionNumber:3,definitionId:"123"}));
  tick();
  await waitFor(() => expect(props.published).toHaveBeenCalledOnce());
  expect(props.close).toHaveBeenCalledOnce();
  expect(actions.readPublication).toHaveBeenLastCalledWith("12","22","author");
});
