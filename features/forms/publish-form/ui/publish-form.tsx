"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import type {
  FormCheckFinding,
  FormDraft,
} from "@/lib/endatix-api/forms/types";
import type { AudienceVariablePresets } from "@/lib/endatix-api/audience/types";
import { useSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import { useEditorDraft } from "../../edit-draft/draft-editor-context";
import { PublishDialog } from "./publish-dialog";
import { useEditorChecks } from "../editor-checks";
import { useQuestionLink, type QuestionLink } from "../finding-question";
import { checkedDraft } from "../checked-draft";
import { useReviewReturn } from "../use-review-return";
import { reviewStorageKey, rememberKeys } from "../publication-run";
import type { PublicationInterruption } from "../publication-interruption";
import { DraftAccessAction } from "../../edit-draft/draft-status";
import { sameObservation } from "@/lib/endatix-api/forms/draft-observation";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/toast";
import type { FormPublication } from "@/lib/endatix-api/forms/types";
import { formRoutes } from "@/lib/routes/form-routes";
import { FirstPublicationNotice, dismissReceipt, useFirstPublicationReceipt, type FirstReview } from "./first-publication-notice";
import { readHead } from "../publication.action";
import { Result } from "@/lib/result";
import { PublishTrigger, type TriggerProps } from "./publish-trigger";
import { PublicationMenu } from "./publication-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ReconcilePublication } from "./reconcile-publication";

interface Props {
  formId: string;
  name: string;
  pendingTheme?:boolean;
  presets?: AudienceVariablePresets | null;
}
type Draft = NonNullable<ReturnType<typeof useEditorDraft>>;
type Snapshot = { head: FormDraft; local: FormCheckFinding[]; revision:number; firstReview?: FirstReview; parkedNote?:string; generation:number };

function queuedReason(count: number) {
  if (!count) return "Reconnect and save the draft before publishing.";
  return `Publishing waits until your ${count} ${count === 1 ? "change reaches" : "changes reach"} the server.`;
}

function disabledReason(draft: Draft, designer: ReturnType<typeof useSurveyDesigner>) {
  const { view } = draft;
  if (designer.hasJsonErrors) return "Fix the JSON errors before publishing.";
  if (view.status === "conflict" || view.status === "recovery")
    return "Resolve the conflicting save first.";
  if (view.status === "saving") return "";
  if (view.status !== "saved") return queuedReason(view.count);
  if (designer.hasUnsavedChanges) return "Waiting for your changes to be saved.";
  if (view.head.activeNumber != null && !view.head.hasUnpublishedChanges) return `No changes since v${view.head.activeNumber}.`;
  return "";
}

function useSnapshotReader(draft: Draft, presets: Props["presets"], dirty:boolean) {
  const checks = useEditorChecks(draft.controller.localDocument, presets);
  const canvas = useRef(dirty);
  canvas.current = dirty;
  return async (firstReview?: FirstReview, parkedNote?: string) => {
    const checked = await checkedDraft(draft.controller, json => checks(json, draft.creator), () => canvas.current);
    if (!checked.snapshot) return checked.notice;
    if (firstReview && firstReview.version !== checked.snapshot.head.version) return "The draft changed. Review the newer edits separately.";
    return {...checked.snapshot,firstReview,parkedNote,revision:draft.controller.revision};
  };
}
function usePublishControl(draft: Draft, presets: Props["presets"], dirty:boolean) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [busy, setBusy] = useState(false);
  const read = useSnapshotReader(draft,presets,dirty);
  async function prepare(firstReview?:FirstReview, note?:string) {
    setBusy(true);
    try {
      const next = await read(firstReview,note);
      if (typeof next==="string") return next;
      if (note !== undefined) rememberKeys(reviewStorageKey(draft.scope,next.head), []);
      setSnapshot(previous=>({...next,generation:(previous?.generation ?? 0)+1}));
    } catch { return "Could not check the draft. Try again."; }
    finally { setBusy(false); }
  }
  async function open(firstReview?:FirstReview) {
    const message = await prepare(firstReview);
    if (message) toast.info(message);
  }
  return {snapshot, setSnapshot, busy, open, prepare};
}

function AccessNotice({interruption, draft, done}:{interruption:PublicationInterruption; draft:Draft; done():void}) {
  const [open, setOpen] = useState(true);
  const {publicationId, reason, message} = interruption;
  return <><Button variant="outline" onClick={() => setOpen(true)}>Publication interrupted</Button>
    <Sheet open={open} onOpenChange={setOpen}><SheetContent>
    <SheetHeader><SheetTitle>Publication interrupted</SheetTitle><SheetDescription>Check your access before trying again.</SheetDescription></SheetHeader>
    <span role="status" className="flex items-center gap-2 text-sm">
    {publicationId && `Stopped watching publication ${publicationId}. `}{message}
    {(reason === "auth" || reason === "modeChanged") && <DraftAccessAction controller={draft.controller} reason={reason}/>}
  </span>{reason==="unavailable" && <ReconcilePublication draft={draft} done={done}/>}</SheetContent></Sheet></>;
}

function useParkedQuestion(draft:Draft, snapshot?: Snapshot) {
  const [parked, park] = useState(false);
  const pending = useRef<() => void>(undefined);
  const note = useRef("");
  const link = useQuestionLink(draft);
  const current = () => !!snapshot && draft.controller.revision === snapshot.revision && sameObservation(draft.controller.savedHead,snapshot.head);
  const jumpTo: QuestionLink = finding => {
    const reveal = current() && link(finding);
    if (reveal) return () => {if (current()) {pending.current = reveal; park(true);}};
  };
  const finishJump = (reviewNote: string) => {
    const reveal = pending.current;
    pending.current = undefined;
    if (reveal) {note.current = reviewNote; reveal();}
    return !!reveal;
  };
  return {parked,park,current,jumpTo,finishJump,note};
}

function useParkedSheet(draft:Draft,control:ReturnType<typeof usePublishControl>,reason:string) {
  const navigation = useParkedQuestion(draft, control.snapshot);
  const close = () => {navigation.park(false); control.setSnapshot(undefined);};
  const recovery = useReviewReturn(async note=>{
    if (draft.view.status==="error" && !draft.controller.needsDiscardReload && navigator.onLine) await draft.controller.resume();
    else if (reason) return reason;
    return control.prepare(control.snapshot?.firstReview,note);
  },()=>navigation.park(false));
  function back() {
    if (navigation.current() && (!reason || !navigator.onLine)) return navigation.park(false);
    void recovery.resumeReview(navigation.note.current);
  }
  return {...navigation,close,back,...recovery};
}

function ReturnProblem({navigation,busy}:{navigation:ReturnType<typeof useParkedSheet>;busy:boolean}) {
  const problem = navigation.problem;
  if (!problem) return null;
  return <Dialog open onOpenChange={open=>{if(!open)navigation.dismissProblem();}}>
    <DialogContent><DialogHeader><DialogTitle>Could not reopen your review</DialogTitle>
      <DialogDescription>{problem.message}</DialogDescription></DialogHeader>
      {problem.note && <label className="space-y-1 text-sm">Your unsubmitted note<Textarea readOnly value={problem.note}/></label>}
      <DialogFooter><Button variant="outline" onClick={navigation.dismissProblem}>Back</Button>
        <Button disabled={busy} onClick={()=>void navigation.resumeReview(problem.note)}>Retry review</Button></DialogFooter>
    </DialogContent></Dialog>;
}
function FirstOrNormalTrigger({formId,draft,control,trigger}: {
  formId:string; draft:Draft; control:ReturnType<typeof usePublishControl>; trigger:TriggerProps;
}) {
  const receipt = useFirstPublicationReceipt();
  if (!receipt) return <PublishTrigger {...trigger}/>;
  async function refresh() {
    const head = await readHead(formId,draft.scope);
    const saved = draft.controller.savedHead;
    if (Result.isSuccess(head) && (head.value.activeNumber !== saved.activeNumber || head.value.version !== saved.version))
      await draft.controller.refreshPublishedHead(head.value);
  }
  return <FirstPublicationNotice open={!control.snapshot} key={receipt.operationId} created={{id:formId,observation:{version:receipt.version,scope:draft.scope}}}
    operationId={receipt.operationId} savedVersion={draft.view.head.version} review={control.open}
    disabled={control.busy || !!trigger.reason} refresh={refresh}/>;
}

function usePublishedNotice(formId: string) {
  const router = useRouter();
  return (view: FormPublication) => {
    const label = view.outcome==="unchanged" ? `No new version · draft matched v${view.definitionNumber}` : `v${view.definitionNumber} is live`;
    toast.success({title:<span role="status">{label}</span>,action:{label:"View",onClick:()=>router.push(formRoutes.overview(formId))}});
  };
}

function triggerReason(control: ReturnType<typeof usePublishControl>, parked: boolean, reason: string) {
  if (control.busy) return "Waiting for the draft save.";
  if (control.snapshot && !parked) return "The Publish dialog is open.";
  return reason;
}

function useAccessInterruption() {
  const [interruption, interrupt] = useState<PublicationInterruption>();
  const router = useRouter();
  function interrupted(reason: PublicationInterruption) {
    interrupt(reason);
    if (reason.reason === "forbidden") router.refresh();
  }
  return {interruption, interrupted,clear:()=>interrupt(undefined)};
}

function PublishControl({draft,...props}: Props & {draft:Draft}) {
  const {interruption, interrupted,clear} = useAccessInterruption();
  const published = usePublishedNotice(props.formId);
  const designer = useSurveyDesigner();
  const reason = props.pendingTheme ? "Save the theme before publishing." : disabledReason(draft,designer);
  const control = usePublishControl(draft, props.presets, !!props.pendingTheme || designer.hasUnsavedChanges || designer.hasJsonErrors);
  const navigation = useParkedSheet(draft,control,reason);
  const {parked,close,back,jumpTo,finishJump,resumeReview} = navigation;
  if (interruption) return <><AccessNotice interruption={interruption} draft={draft} done={()=>{close();clear();}}/>
    {interruption.reason === "forbidden" && <PublicationMenu draft={draft} reason="" pendingTheme={props.pendingTheme}/>}</>;
  return <>
    {parked && <Button variant="outline" size="sm" className="h-8 rounded-full border-info-border bg-info-background px-3 text-[13px] dark:bg-info-background" onClick={back}><ArrowLeft aria-hidden className="size-3.5"/>Back to publish</Button>}
    <FirstOrNormalTrigger formId={props.formId} draft={draft} control={control} trigger={{draft,pendingTheme:props.pendingTheme,reason:triggerReason(control, parked, reason),open:parked ? back : () => control.open()}}/>
    {control.snapshot && <PublishDialog key={control.snapshot.generation} {...props} {...control.snapshot} scope={draft.scope} controller={draft.controller} close={close}
      parked={parked} published={published} interrupt={interrupted} jumpTo={jumpTo} finishJump={finishJump} resumeReview={resumeReview}/>}
    <ReturnProblem navigation={navigation} busy={control.busy}/>
  </>;
}

export function PublishForm(props: Props) {
  const draft = useEditorDraft();
  const receipt = useFirstPublicationReceipt();
  const inaccessibleReceipt = !!receipt && !draft?.canPublish;
  useEffect(() => {
    if (inaccessibleReceipt) {
      toast.info("Form created. Publication status cannot be verified with the current access or editor mode.");
      dismissReceipt();
    }
  }, [inaccessibleReceipt]);
  if (!draft) return null;
  if (draft.canPublish && draft.view.status === "conflict")
    return <PublishTrigger draft={draft} reason="Resolve the conflicting save first." open={() => {}}/>;
  return draft.canPublish ? <PublishControl {...props} draft={draft} /> : <PublicationMenu draft={draft} reason="" pendingTheme={props.pendingTheme}/>;
}
