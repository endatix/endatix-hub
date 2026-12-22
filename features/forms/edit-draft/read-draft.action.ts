"use server";

import { Permissions } from "@/features/auth/authorization";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { designerForms } from "./designer-access.server";

/** The form's draft as saved now; `undefined` when it cannot be read. */
export async function readDraftAction(
  formId: string,
): Promise<FormDraft | undefined> {
  const access = await designerForms(Permissions.Forms.View, "");
  if (!("forms" in access)) return undefined;
  const read = await access.forms.drafts.get(formId);
  return read.success ? read.data : undefined;
}
