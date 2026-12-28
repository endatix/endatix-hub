"use server";

import { Permissions } from "@/features/auth/authorization";
import type { FormCheckReport } from "@/lib/endatix-api/forms/draft-types";
import { Result, toResult } from "@/lib/result";
import {
  designerForms,
  type DesignerOwner,
} from "../edit-draft/designer-access.server";

/** The server's draft-stage checks on the form's saved draft. Saves and publishes nothing. */
export async function checkDraftAction(
  owner: DesignerOwner,
): Promise<Result<FormCheckReport>> {
  const access = await designerForms(
    Permissions.Forms.Edit,
    "You don't have permission to edit this form.",
    owner,
    "check it",
  );
  if (!("forms" in access)) return Result.error(access.message);
  return toResult(await access.forms.drafts.checks(owner.formId), {
    fallbackMessage: "Could not check the draft.",
    logMessage: "Form draft check failed.",
    loggerName: "forms.draft-checks",
  });
}
