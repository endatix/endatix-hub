"use client";

import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { downloadText } from "@/lib/utils/files-download";
import { Result, toActionFailure } from "@/lib/result";
import type { DraftAutosave, DraftView } from "@/lib/survey-features/draft-autosave/controller";
import { readConflictHead } from "./read-conflict-head.action";

interface Props {
  controller: DraftAutosave;
  view: DraftView;
  scope: string;
  formId: string;
  recheck: boolean;
  dismiss(): void;
}

async function currentHead({controller, formId, scope, view}: Props, signal: AbortSignal) {
  if (view.status === "recovery" && !navigator.onLine) return Result.success(view.head);
  const stopped = new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), {once:true}));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {timer = setTimeout(() => reject(new Error("Timed out")), 15000);});
  try {
    await Promise.race([controller.flush(), stopped, timeout]);
    return await Promise.race([readConflictHead(formId, scope), stopped, timeout]);
  } finally { clearTimeout(timer); }
}

function useResolutionRequest(props: Props) {
  const [phase, setPhase] = useState<"idle" | "reading" | "resolving">(props.recheck ? "reading" : "idle");
  const [error, setError] = useState<string>();
  const pending = useRef<AbortController | null>(null);
  async function review(keep?: boolean) {
    const request = new AbortController();
    pending.current = request;
    setPhase("reading"); setError(undefined);
    try {
      const head = await currentHead(props, request.signal).catch(toActionFailure<DraftView["head"]>("Could not check the current draft. Your local changes are kept. Try again."));
      if (request.signal.aborted) return;
      if (Result.isError(head)) return setError(head.message);
      if (keep === undefined) { props.controller.reviewHead(props.view.head, head.value); return; }
      setPhase("resolving");
      await props.controller.resolveReviewed(keep, props.view.head, head.value);
    } catch { setError("Could not keep the resolution on this device."); }
    finally { if (!request.signal.aborted) setPhase("idle"); }
  }
  return {busy:phase !== "idle", resolving:phase === "resolving", error, choose:review, cancel:() => pending.current?.abort()};
}

function useResolution(props: Props) {
  const request = useResolutionRequest(props);
  const recheck = useEffectEvent(() => { void request.choose(); });
  const cancel = useEffectEvent(() => request.cancel());
  useEffect(() => {
    if (props.recheck) recheck();
    return () => cancel();
  }, [props.recheck]);
  return request;
}

function ResolutionActions({controller, conflict, action}: Readonly<{
  controller: DraftAutosave; conflict: boolean; action: ReturnType<typeof useResolution>;
}>) {
  const download = () => downloadText(controller.rawText ?? controller.localDocument, "local-form-draft.json", "application/json");
  if (conflict && !controller.hasLocalWork) return <DialogFooter>
    <Button disabled={action.busy} onClick={()=>void action.choose(false)}>Load latest draft</Button>
  </DialogFooter>;
  return <DialogFooter className="flex-wrap">
    <Button variant="outline" onClick={download}>Download local copy</Button>
    <Button disabled={action.busy} variant="outline" onClick={() => void action.choose(false)}>
      {conflict ? "Load server version" : "Use the server copy"}
    </Button>
    <Button disabled={action.busy} onClick={() => void action.choose(true)}>
      {conflict ? "Keep mine" : "Restore my changes"}
    </Button>
  </DialogFooter>;
}

function ResolutionDetails({view, controller}: Readonly<Pick<Props, "view" | "controller">>) {
  const conflict = view.status === "conflict";
  const saver = view.head.lastModifiedBy?.userId;
  if (conflict && !controller.hasLocalWork) return <>
    <DialogTitle>This form changed elsewhere</DialogTitle>
    <DialogDescription>There are no edits on this device to restore. Load the latest saved draft to continue.</DialogDescription>
  </>;
  return <>
    <DialogTitle>{conflict ? "This form changed elsewhere" : "Unsaved changes found on this device"}</DialogTitle>
    <DialogDescription>{view.message ?? (conflict
      ? "Load the server version to discard your local changes, or keep your changes as the latest draft. Close to review later from Draft actions."
      : "This device has changes that haven’t reached the server. Restore them or use the server copy.")}</DialogDescription>
    {controller.serverMoved && <p>Restoring saves your copy over the version saved by {saver ? `user ${saver}` : "another editor"}. Their save stays in the draft history.</p>}
  </>;
}

export function DraftResolution(props: Readonly<Props>) {
  const action = useResolution(props);
  const conflict = props.view.status === "conflict";
  if (!conflict && props.view.status !== "recovery") return null;
  const dismissible = conflict && !action.resolving;
  return <Dialog open onOpenChange={open => { if (!open && dismissible) { action.cancel(); props.dismiss(); } }}>
    <DialogContent showCloseButton={dismissible} onCloseAutoFocus={event => {
      const trigger = document.getElementById(`draft-actions-${props.formId}`);
      if (trigger) { event.preventDefault(); trigger.focus(); }
    }}>
      <ResolutionDetails view={props.view} controller={props.controller}/>
      {action.error && <p role="alert">{action.error}</p>}
      <ResolutionActions controller={props.controller} action={action} conflict={conflict}/>
    </DialogContent>
  </Dialog>;
}
