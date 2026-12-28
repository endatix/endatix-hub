"use server";

import { revalidatePath } from "next/cache";
import { Permissions } from "@/features/auth/authorization";
import type { ApiError } from "@/lib/endatix-api/shared/api-result";
import { Result, toResult } from "@/lib/result";
import { inTime } from "@/lib/utils/in-time";
import {
  designerForms,
  type DesignerOwner,
} from "../edit-draft/designer-access.server";
import { ANSWER_WITHIN_MS } from "../edit-draft/time-limits";
import type { AccessChoice, SaveAccessReply } from "./who-can-open";

const NOT_SAVED = "Could not save who can open the form.";

function replyTo(error: ApiError): SaveAccessReply {
  const { statusCode = 0, peopleWithSeveral } = error.error.details ?? {};
  const failure = toResult(error, {
    fallbackMessage: NOT_SAVED,
    logMessage: "Saving who can open a form failed.",
    loggerName: "forms.access",
  });
  if (statusCode < 400 || statusCode >= 500) return { kind: "unreachable" };
  return {
    kind: "refused",
    message: Result.isError(failure) ? failure.message : NOT_SAVED,
    ...(peopleWithSeveral && { peopleWithSeveral }),
  };
}

/** `choice` comes from the browser, and the limit is permanent: only what the author can pick counts. */
const isChoice = (choice: AccessChoice | null) =>
  choice?.isPublic === true ||
  (choice?.isPublic === false &&
    (choice.limitOnePerUser === undefined || choice.limitOnePerUser === true));

async function save(
  owner: DesignerOwner,
  choice: AccessChoice,
): Promise<SaveAccessReply> {
  if (!isChoice(choice)) return { kind: "refused", message: NOT_SAVED };
  const access = await designerForms(
    Permissions.Forms.Edit,
    "You don't have permission to edit this form.",
    owner,
    "change who can open it",
  );
  if (!("forms" in access))
    return access.isOutage
      ? { kind: "unreachable" }
      : { kind: "refused", message: access.message };
  const { formId } = owner;
  const saved = await access.forms.update(
    formId,
    choice.isPublic
      ? { isPublic: true }
      : {
          isPublic: false,
          ...(choice.limitOnePerUser && { limitOnePerUser: true }),
        },
  );
  if (!saved.success) return replyTo(saved);
  // Not the designer: rendering it again could cost the open canvas.
  revalidatePath("/(main)/forms");
  revalidatePath(`/(main)/forms/${formId}`);
  return { kind: "saved" };
}

/** Saves who can open the form, with the limit in the same call. A save without an answer may still arrive. */
export async function saveFormAccessAction(
  owner: DesignerOwner,
  choice: AccessChoice,
): Promise<SaveAccessReply> {
  return inTime<SaveAccessReply>(save(owner, choice), ANSWER_WITHIN_MS, {
    kind: "unreachable",
  });
}
