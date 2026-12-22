"use server";

import { revalidatePath } from "next/cache";
import { Permissions } from "@/features/auth/authorization";
import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import {
  ApiErrorType,
  type ApiError,
} from "@/lib/endatix-api/shared/api-result";
import { Result, toResult } from "@/lib/result";
import {
  designerForms,
  movedDraft,
  type Refused,
} from "./designer-access.server";

/**
 * `conflict` carries the draft that was saved since this one was read. `unconfirmed` got no clear
 * answer: the save can still have reached the draft.
 */
export type DraftSaveReply =
  | { kind: "saved" | "conflict"; head: FormDraft }
  | { kind: "unconfirmed"; message: string }
  | Refused;

const UNCLEAR: readonly ApiErrorType[] = [
  ApiErrorType.NetworkError,
  ApiErrorType.ServerError,
  // The API took the save, but its answer could not be read.
  ApiErrorType.JsonParseError,
];
const kindOf = ({ error }: ApiError) =>
  UNCLEAR.includes(error.type) ? "unconfirmed" : "failed";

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
  const theirs = await movedDraft(access.forms, formId, reply);
  if (theirs) return { kind: "conflict", head: theirs };
  const failure = toResult(reply, {
    fallbackMessage: "Could not save the draft. Try again.",
    logMessage: "Draft save failed.",
    loggerName: "forms.draft",
  });
  return {
    kind: kindOf(reply),
    message: Result.isError(failure) ? failure.message : "Try again.",
  };
}
