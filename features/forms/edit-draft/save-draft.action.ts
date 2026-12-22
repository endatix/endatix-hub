"use server";

import { revalidatePath } from "next/cache";
import { canonicalSurvey } from "@endatix/survey-journal/hash";
import { Permissions } from "@/features/auth/authorization";
import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { staleDraft } from "@/lib/endatix-api/forms/drafts";
import { isPreconditionFailed } from "@/lib/endatix-api/shared/api-result";
import { Result, toResult } from "@/lib/result";
import { designerForms, type Refused } from "./designer-access.server";

/** `conflict` carries the draft that was saved since this one was read. */
export type DraftSaveReply =
  | { kind: "saved" | "conflict"; head: FormDraft }
  | Refused;

function sameSurvey(left: string, right: string) {
  try {
    return canonicalSurvey(left) === canonicalSurvey(right);
  } catch {
    return false;
  }
}

/** Saves the designer's survey to the form's draft. The live form does not change. */
export async function saveDraftAction(
  formId: string,
  observed: DraftObservation,
  jsonData: string,
): Promise<DraftSaveReply> {
  const access = await designerForms(
    Permissions.Forms.Edit,
    "You don't have permission to edit this form.",
  );
  if (!("forms" in access)) return access;

  const reply = await access.forms.drafts.replace(formId, observed, jsonData);
  if (reply.success) {
    // Reopening the designer from the browser's history must not show the draft from before this save.
    revalidatePath(`/(main)/forms/${formId}/design`);
    return { kind: "saved", head: reply.data };
  }
  if (isPreconditionFailed(reply)) {
    const head = staleDraft(reply);
    // The same survey is a save whose reply was lost, not someone else's draft.
    if (head)
      return {
        kind: sameSurvey(head.jsonData, jsonData) ? "saved" : "conflict",
        head,
      };
  }
  const failure = toResult(reply, {
    fallbackMessage: "Could not save the draft. Try again.",
    logMessage: "Draft save failed.",
    loggerName: "forms.draft",
  });
  return {
    kind: "failed",
    message: Result.isError(failure) ? failure.message : "Try again.",
  };
}
