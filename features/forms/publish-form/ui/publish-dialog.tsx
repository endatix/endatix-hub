import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { Check, CircleAlert, Clock, LoaderCircle, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import type { QuestionLink } from "../finding-question";
import { usePublication, type PublicationSession } from "../use-publication";
import { CheckFindings } from "./check-findings";
import { PublicationReview } from "./publication-review";
import { refreshAfterPublication } from "../publication-run";
import { committedVersionLabel } from "../publication-receipt";
import { missingReviewToken } from "../finding-consent";
import { exportCheckStatus } from "../publication-rows";
import { ReviewDisclosureProvider } from "./review-disclosure";

type Run = ReturnType<typeof usePublication>;
interface Props extends PublicationSession { name:string; parked:boolean; jumpTo: QuestionLink; finishJump(note:string):boolean; resumeReview(note:string):void }

const checkIcons = {
  "Checked": Check, "Checking…": LoaderCircle, "Needs review": TriangleAlert,
  "Pending": Clock, "Could not complete check": CircleAlert,
};

function CheckRow({run}: Readonly<{run:Run}>) {
  if (run.step==="publish" && run.check.status==="checking" && !publicationChecking(run))
    return <output className="block text-xs text-muted-foreground">Export names · No separate result reported</output>;
  const status = exportCheckStatus(run.check);
  const Icon = checkIcons[status];
  return <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
    <output className="inline-flex items-center gap-1.5">Export names · <Icon aria-hidden data-status={status}
      className="size-3 data-[status=Checked]:text-success data-[status='Checking…']:motion-safe:animate-spin data-[status='Needs_review']:text-warning data-[status='Could_not_complete_check']:text-warning"/>{status}</output>
    {run.check.status === "pending" && <span>Starts when you are back online</span>}
    {run.step === "sheet" && ["checked","failed"].includes(run.check.status) && <Button variant="link" className="ml-auto h-auto p-0 text-xs underline underline-offset-2" disabled={run.busy} onClick={run.reviewAgain}>Review again</Button>}
    {run.check.error && <p className="basis-full" role="alert">{run.check.error}</p>}</div>;
}
function help(run:Run) {
  if (run.findings.some(f=>f.blocking)) return "Fix the blocking problem to publish.";
  if (run.check.status === "pending") return "Publishing waits until you are back online.";
  if (run.check.status === "failed") return "Run the check again before publishing.";
  if (run.findings.some(f=>missingReviewToken(f)))
    return "Choose Review again to get a current warning before acknowledging it.";
  if (run.findings.some(f=>f.code === "export/check-incomplete" && f.requiresAck && !run.remembered.includes(f.key))) return "Run the check again, or confirm you want to publish without it.";
  if (run.findings.some(f=>f.requiresAck && !run.remembered.includes(f.key))) return "Confirm you reviewed the warning.";
  return "";
}
function ProgressStage({label,state}: Readonly<{label:string;state:"done"|"current"|"waiting"}>) {
  const Icon = {done:Check,current:LoaderCircle,waiting:Clock}[state];
  return <span aria-current={state==="current" ? "step" : undefined} data-stage={state}
    className="inline-flex items-center gap-1.5 data-[stage=current]:font-semibold data-[stage=waiting]:text-muted-foreground">
    <Icon aria-hidden className={state==="current" ? "size-3.5 text-primary motion-safe:animate-spin" : "size-3.5"}/>{label}</span>;
}
function publicationChecking(run:Run) {
  const status = run.publication?.status;
  return !status || status==="queued" || status==="checking";
}
function progressState(run:Run) {
  const early = publicationChecking(run);
  const committed = run.publication?.outcome;
  const label = committed && run.publication ? committedVersionLabel(run.publication) : "Next version live";
  let publishing: "waiting" | "done" | "current" = "current";
  if (early) publishing = "waiting";
  else if (committed) publishing = "done";
  return {early,committed,label,publishing} as const;
}
function Progress({run}: Readonly<{run:Run}>) {
  const {early,committed,label,publishing} = progressState(run);
  if (run.publication?.status==="failed" && !committed)
    return <output aria-label="Publication progress" className="block mr-auto text-sm text-destructive">Publication stopped before commit.</output>;
  const checking = run.check.status === "checking" ? "Export names · Checking…" : "Checking…";
  return <output aria-label="Publication progress" className="mr-auto flex min-h-9 flex-wrap items-center gap-2 text-[13px]">
    <ProgressStage state={early?"current":"done"} label={early?checking:"Checking"}/><span aria-hidden>→</span>
    <ProgressStage state={publishing} label={publishing==="current"?"Publishing…":"Publishing"}/><span aria-hidden>→</span>
    <ProgressStage state={committed?"done":"waiting"} label={label}/></output>;
}

const operationStatus = {
  queued:"Queued",checking:"Checking…",committing:"Publishing…",published:"Published",rolling_out:"Rolling out",completed:"Completed",failed:"Failed",refused:"Refused",
};
function CompetingPublication({run,resume}:Readonly<{run:Run;resume:Props["resumeReview"]}>) {
  const operation = run.publication;
  return <>
    <div className="space-y-2 px-4 py-3 text-sm sm:px-6">
      <p>{operation ? `Watching draft ${operation.draftVersion} · Publication ${operation.id}` : "Reading the other publication…"}</p>
      {operation && <output className="block">{operationStatus[operation.status]}</output>}
      {operation?.failureReason && <p>{operation.failureReason}</p>}
      {run.error && <p role="alert">{run.error}</p>}
    </div>
    <DialogFooter className="flex-row justify-end px-4 pt-2 pb-4 sm:px-6">
      {run.error && <Button variant="outline" disabled={run.busy} onClick={run.retry}>{run.watch ? "Retry progress" : "Refresh draft"}</Button>}
      <Button disabled={run.busy} onClick={()=>resume(run.note)}>Return to my review</Button>
    </DialogFooter>
  </>;
}
function Footer({run}:Readonly<{run:Run}>) {
  if (run.conflict) return <><span>This form is already being published</span><Button variant="outline" onClick={run.close}>Close</Button><Button onClick={run.watchConflict}>Watch it</Button></>;
  if (run.step === "publish") return <ProgressFooter run={run}/>;
  if (run.starting) return <output>Submitting publication request…</output>;
  if (run.busy && run.diff) return <output>Verifying the reviewed draft…</output>;
  return <ReadyFooter run={run}/>;
}
function ReadyFooter({run}:Readonly<{run:Run}>) {
  const reason = help(run);
  return <><span id="publish-sheet-reason" tabIndex={reason ? 0 : undefined} className="min-w-0 flex-1 rounded-sm text-xs text-muted-foreground focus-visible:outline-ring">{reason}</span><Button variant="outline" onClick={run.close}>Cancel</Button>
    {run.error ? <Button onClick={run.retry}>Review again</Button> : <Button aria-describedby="publish-sheet-reason" disabled={!!reason || run.busy || !run.diff} onClick={run.publish}>{run.refused ? "Publish anyway" : "Publish"}</Button>}</>;
}
function ProgressFooter({run}:Readonly<{run:Run}>) {
  const stoppedLabel = refreshAfterPublication(run.publication) ? "Refresh draft" : "Review again";
  const retryLabel = run.watching ? "Retry progress" : stoppedLabel;
  return <><Progress run={run}/>
    {!run.locked && <Button variant="outline" onClick={run.close}>Close</Button>}
    {(run.error || run.publication?.status === "failed") && <Button disabled={run.busy} onClick={run.retry}>{retryLabel}</Button>}</>;
}
function Failure({run}:Readonly<{run:Run}>) {
  const view = run.publication;
  if (view?.status !== "failed") return null;
  const committed = refreshAfterPublication(view);
  return <div role="alert" className="space-y-1 rounded-lg border border-destructive/35 bg-destructive/10 px-3.5 py-3"><strong>{committed ? "Processing failed after publication" : "Publishing failed"}</strong>
    <p>{committed ? committedVersionLabel(view) : "Nothing changed for respondents. Your draft is saved."}</p>
    <p>{view.failureReason} Reference: {view.id}</p></div>;
}
function refusalReason(run: Run) {
  if (run.findings.some(f=>f.blocking)) return "Publication found a blocking issue. Fix it before trying again.";
  if (run.findings.some(f=>f.code==="export/check-incomplete")) return "The export-name check could not complete after you clicked Publish. Review the check below.";
  return "Publication found a warning after you clicked Publish. Review it below before publishing anyway.";
}
function RefusalNotice({run}:Readonly<{run:Run}>) {
  const alert = useRef<HTMLDivElement>(null);
  useEffect(()=>{alert.current?.focus();},[]);
  return <div ref={alert} tabIndex={-1} role="alert" className="space-y-1 rounded-lg border border-warning-border bg-warning-background px-3.5 py-3">
    <strong>Nothing was published yet</strong><p>{refusalReason(run)}</p></div>;
}
function ReviewChecks({run,jumpTo}:Readonly<{run:Run;jumpTo:QuestionLink}>) {
  const checking = !run.diff || run.busy || run.check.status !== "checked";
  return <CheckFindings {...run} document={run.diff?.draftJson} busy={run.step!=="sheet" || run.busy} reviewed={run.remembered} checking={checking} jumpTo={jumpTo}><CheckRow run={run}/></CheckFindings>;
}
function ReviewDocument({run,locked}:Readonly<{run:Run;locked:boolean}>) {
  if (run.diff) return <PublicationReview diff={run.diff} note={run.note} onNote={run.setNote} readOnly={locked}/>;
  if (!run.note || !run.error) return null;
  return <label className="block space-y-1">Your unsubmitted note<Textarea readOnly value={run.note}/></label>;
}
function Body({run,jumpTo,position}:Readonly<{run:Run;jumpTo:QuestionLink;position:RefObject<number>}>) {
  const locked = run.step !== "sheet" || run.busy;
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{if(body.current) body.current.scrollTop=position.current;},[position]);
  return <div ref={body} onScroll={e=>{position.current=e.currentTarget.scrollTop;}} className="min-h-0 space-y-3.5 overflow-auto px-4 pt-2 pb-4 text-sm sm:px-6">
    {run.refused && <RefusalNotice run={run}/>}
    <Failure run={run}/>
    {run.error && <p role="alert">{run.error}</p>}
    {!run.diff && run.busy && <output className="block">Preparing the saved draft for review…</output>}
    <ReviewChecks run={run} jumpTo={jumpTo}/>
    <ReviewDocument run={run} locked={locked}/>
  </div>;
}
export function PublishDialog(props:Readonly<Props>) {
  const run = usePublication(props);
  const title = useRef<HTMLHeadingElement>(null);
  const position = useRef(0);
  const live = run.diff ? run.diff.publishedNumber : props.head.activeNumber;
  const competing = run.step==="competing";
  useEffect(()=>{if(competing) title.current?.focus({preventScroll:true});},[competing]);
  const heading = dialogHeading(competing,live,props.name);
  const description = competing ? "Your changes and note were not submitted." : publicationDescription(live,props.firstReview);
  return <ReviewDisclosureProvider><Dialog open={!props.parked} onOpenChange={open => {if (!open && !run.locked) run.close();}}>
    <DialogContent showCloseButton={!run.locked} className="flex max-h-[calc(100dvh-1rem)] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden rounded-xl bg-card p-0 text-card-foreground sm:w-[620px] sm:max-w-[calc(100%-2rem)] sm:max-h-[min(760px,calc(100dvh-2rem))]"
      onOpenAutoFocus={event=>{event.preventDefault();title.current?.focus({preventScroll:true});}}
      onCloseAutoFocus={event=>{event.preventDefault();if (!props.finishJump(run.note)) document.getElementById(`publish-${props.formId}`)?.focus({preventScroll:true});}}>
      <DialogHeader className="shrink-0 gap-1 pt-4 pr-14 pb-2 pl-4 text-left sm:pt-5 sm:pl-6"><DialogTitle ref={title} tabIndex={-1}>{heading}</DialogTitle>
        <DialogDescription>{description}</DialogDescription></DialogHeader>
      {competing ? <CompetingPublication run={run} resume={props.resumeReview}/> : <>
        <Body run={run} jumpTo={props.jumpTo} position={position}/><DialogFooter className="shrink-0 flex-row flex-wrap items-center justify-end px-4 pt-3 pb-4 sm:px-6 sm:pb-5"><Footer run={run}/></DialogFooter></>}
    </DialogContent></Dialog></ReviewDisclosureProvider>;
}

function dialogHeading(competing:boolean,live:number | null | undefined,name:string) {
  if (competing) return "Watching another publication";
  return live == null ? `Publish “${name}”` : "Publish changes";
}

function publicationDescription(live: number | null | undefined,firstReview:Props["firstReview"]) {
  if (firstReview) return "Publish the version saved at creation. This does not change whether the form accepts responses.";
  return live == null ? "Its first version goes live for new respondents." : `The next version goes live for new respondents. v${live} stays in history.`;
}
