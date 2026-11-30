import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Result } from "@/lib/result";
import type { DraftAutosave } from "@/lib/survey-features/draft-autosave/controller";
import { readHead } from "../publication.action";
import { clearReviews, reviewStorageKey } from "../publication-run";

type RecoveryDraft = {formId:string;scope:string;controller:Pick<DraftAutosave,"refreshPublishedHead">};

async function reconcileHead(draft:RecoveryDraft) {
  const head = await readHead(draft.formId,draft.scope);
  if (Result.isError(head)) return head;
  await draft.controller.refreshPublishedHead(head.value);
  clearReviews(reviewStorageKey(draft.scope,head.value));
  const live = head.value.activeNumber;
  return Result.success(live == null ? "There is no live version yet." : `Current live version: v${live}.`);
}

function useHeadReconciliation(draft:RecoveryDraft) {
  const pending = useRef(false);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [verified,setVerified] = useState(false);
  async function refresh() {
    if (pending.current) return;
    pending.current=true; setBusy(true); setVerified(false);
    try {
      const result = await reconcileHead(draft);
      if (Result.isError(result)) return setMessage(result.message);
      setMessage(result.value);
      setVerified(true);
    } catch {setMessage("Could not confirm the saved draft. Check again.");}
    finally {pending.current=false;setBusy(false);}
  }
  return {message,busy,verified,refresh};
}
export function ReconcilePublication({draft,done}:Readonly<{draft:RecoveryDraft;done():void}>) {
  const {message,busy,verified,refresh}=useHeadReconciliation(draft);
  return <div className="space-y-2 px-4 text-sm">
    <p>Check the current draft before returning to the designer. This does not submit a publication.</p>
    {message && <output className="block">{message}</output>}
    <Button variant="outline" disabled={busy} onClick={()=>void refresh()}>{busy?"Checking…":"Check current draft"}</Button>
    {verified && <Button onClick={done}>Return to designer</Button>}
  </div>;
}
