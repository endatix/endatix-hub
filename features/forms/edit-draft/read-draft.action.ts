"use server";

import { Permissions } from "@/features/auth/authorization";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { Result, toResult } from "@/lib/result";
import { designerForms, type DesignerOwner } from "./designer-access.server";

/** The form's draft as saved now, for the account that opened the designer. */
export async function readDraftAction(
  owner: DesignerOwner,
): Promise<Result<FormDraft>> {
  const access = await designerForms(
    Permissions.Forms.View,
    "You don't have permission to view this form.",
    owner,
  );
  if (!("forms" in access)) return Result.error(access.message);
  return toResult(await access.forms.drafts.get(owner.formId), {
    fallbackMessage: "Could not read the draft.",
    logMessage: "Draft read failed.",
    loggerName: "forms.draft",
  });
}
