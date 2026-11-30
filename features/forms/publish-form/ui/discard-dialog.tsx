import { useRef, useState, type RefObject } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/components/ui/toast";
import type { FormDraft, ReviewedLiveTarget } from "@/lib/endatix-api/forms/types";
import type { HeaderDraft } from "../../ui/editor/header-status-context";
import { discardDraftAction } from "../../edit-draft/save-draft.action";
import { reloadEditorDraft } from "../../edit-draft/draft-status";

export interface DiscardReview { head: FormDraft; revision: number; count: number; liveTarget: ReviewedLiveTarget }
interface Props {
  draft: HeaderDraft; review: DiscardReview; close(): void; trigger: RefObject<HTMLButtonElement | null>; reason: string; dirty: boolean;
}

function changes(count: number) {
  return count === 1 ? "Your 1 change since then is removed from the draft." : `Your ${count} changes since then are removed from the draft.`;
}

function useDiscard({draft, review, close}: Props) {
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState("");
  async function confirm() {
    if (draft.controller.revision !== review.revision) return setError("Your draft changed. Cancel and review it again.");
    setBusy(true);
    try {
      const result = await draft.controller.discard(review.head, proof => discardDraftAction(draft.formId, draft.scope, {...proof, liveTarget: review.liveTarget}));
      if (result.kind === "stale") return setStale(true);
      if (result.kind !== "saved") return setError(result.message);
      toast.success(`Draft reset to v${result.head.activeNumber}`);
      close();
    } catch { setError("Could not verify the reset on this device. Reload to check the draft."); }
    finally { setBusy(false); }
  }
  const reload = () => {setBusy(true); return reloadEditorDraft(draft.controller).finally(() => setBusy(false));};
  return {busy, stale, error, confirm, reload};
}

function DiscardButtons({props, state}: Readonly<{props: Props; state: ReturnType<typeof useDiscard>}>) {
  const {busy, stale, confirm} = state;
  const {controller} = props.draft;
  const canReload = () => controller.needsDiscardReload || (!props.dirty && controller.isSaved && controller.revision === props.review.revision);
  return <AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
    {stale || state.error ? <AlertDialogAction disabled={busy || !canReload()} onClick={event => {event.preventDefault(); if (canReload()) void state.reload();}}>Reload</AlertDialogAction>
      : <AlertDialogAction variant="destructive" disabled={busy || !!props.reason} onClick={event => { event.preventDefault(); void confirm(); }}>
        {busy ? "Discarding…" : "Discard changes"}</AlertDialogAction>}
  </AlertDialogFooter>;
}

export function DiscardDialog(props: Readonly<Props>) {
  const title = useRef<HTMLHeadingElement>(null);
  const state = useDiscard(props);
  const {busy, stale, error} = state;
  const {review, close, trigger} = props;
  if (props.draft.view.status === "conflict" || props.draft.view.status === "recovery") return null;
  return <AlertDialog open onOpenChange={open => { if (!open && !busy) close(); }}>
    <AlertDialogContent onOpenAutoFocus={event => { event.preventDefault(); title.current?.focus(); }}
      onCloseAutoFocus={event => { event.preventDefault(); (trigger.current ?? document.getElementById(`draft-actions-${props.draft.formId}`))?.focus(); }}>
      <AlertDialogHeader><AlertDialogTitle ref={title} tabIndex={-1}>{stale ? "The draft changed" : "Discard unpublished changes?"}</AlertDialogTitle>
        <AlertDialogDescription>{stale ? "Nothing was discarded." : `The draft goes back to v${review.liveTarget.publishedNumber}, the live version. ${changes(review.count)} They stay in the draft history.`}</AlertDialogDescription>
      </AlertDialogHeader>
      {stale ? <p role="alert">Someone changed the draft since you opened it. Reload to see their changes.</p>
        : <p className="text-sm text-muted-foreground">Restorable from Version history · Phase 2</p>}
      {error && <p role="alert">{error}</p>}
      <DiscardButtons props={props} state={state}/>
    </AlertDialogContent>
  </AlertDialog>;
}
