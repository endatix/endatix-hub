import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import { publicationStatuses, type FormPublication } from "@/lib/endatix-api/forms/types";
import { Result } from "@/lib/result";
import { isFormVersion, validateEndatixId } from "@/lib/utils/type-validators";
import { readHead, readLiveDefinition } from "./publication.action";

function hasCommitReceipt(view: FormPublication) {
  return (view.outcome === "published" || view.outcome === "unchanged") &&
    Number.isSafeInteger(view.definitionNumber) && (view.definitionNumber ?? 0) > 0 &&
    Result.isSuccess(validateEndatixId(view.definitionId ?? "", "definitionId"));
}

function validDisposition(view: FormPublication) {
  if (["published","rolling_out","completed"].includes(view.status)) return hasCommitReceipt(view);
  const commitClaim = view.committedAt != null || view.outcome != null || view.definitionId != null;
  return !commitClaim || (view.status==="failed" && hasCommitReceipt(view));
}

export function isFormPublication(view: FormPublication, formId: string) {
  return view?.formId === formId && (view.mode === undefined || view.mode === "publish") &&
    publicationStatuses.includes(view.status) && isFormVersion(view.draftVersion) &&
    Result.isSuccess(validateEndatixId(view.id, "publicationId")) && validDisposition(view);
}

export function matchesReviewedDraft(view: FormPublication, reviewed: DraftObservation) {
  return view.draftVersion === reviewed.version &&
    (reviewed.version !== "0" || view.baselineToken == null || view.baselineToken === reviewed.baselineToken);
}

export function matchesAdmission(view: FormPublication, formId: string, reviewed: DraftObservation) {
  return isFormPublication(view, formId) && matchesReviewedDraft(view, reviewed);
}

type CommitIdentity = Pick<FormPublication,"definitionId"|"definitionNumber"|"outcome">;

export function commitIdentity(view?:CommitIdentity) {
  return view?.outcome ? JSON.stringify([view.definitionId,view.definitionNumber,view.outcome]) : null;
}

export function retainsCommitReceipt(previous: string | null, next: FormPublication) {
  return previous===null || previous===commitIdentity(next);
}

export function committedVersionLabel(view: FormPublication) {
  return view.outcome==="unchanged" ? `No new version · draft matched v${view.definitionNumber}` : `Published v${view.definitionNumber}`;
}

export async function publicationAnnouncement(view:FormPublication, scope:string, activeNumber?:number|null) {
  if (view.outcome==="published" && view.definitionNumber===activeNumber) {
    const live = await readLiveDefinition(view.formId,scope).catch(()=>undefined);
    if (live && Result.isSuccess(live) && live.value.id===view.definitionId && live.value.number===view.definitionNumber)
      return `v${view.definitionNumber} is live`;
  }
  return committedVersionLabel(view);
}

export async function uncertainPublicationMessage(formId: string, scope: string) {
  const head = await readHead(formId, scope).catch(() => undefined);
  const active = head && Result.isSuccess(head) && head.value?.activeNumber;
  const message = active ? `The form's current published version is v${active}.` : "Publication has not been confirmed.";
  return `${message} The original request may have run.`;
}
