import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import { publicationStatuses, type FormPublication } from "@/lib/endatix-api/forms/types";
import { Result } from "@/lib/result";
import { validateEndatixId } from "@/lib/utils/type-validators";
import { readHead } from "./publication.action";

export function isFormPublication(view: FormPublication, formId: string) {
  return view?.formId === formId && (view.mode === undefined || view.mode === "publish") &&
    publicationStatuses.includes(view.status);
}

export function matchesAdmission(view: FormPublication, formId: string, reviewed: DraftObservation) {
  return isFormPublication(view, formId) && view.draftVersion === reviewed.version &&
    Result.isSuccess(validateEndatixId(view.id, "publicationId")) &&
    (reviewed.version !== "0" || view.baselineToken == null || view.baselineToken === reviewed.baselineToken);
}

export async function uncertainPublicationMessage(formId: string, scope: string) {
  const head = await readHead(formId, scope).catch(() => undefined);
  const active = head && Result.isSuccess(head) && head.value?.activeNumber;
  const message = active ? `The form's current published version is v${active}.` : "Publication has not been confirmed.";
  return `${message} The original request may have run.`;
}
