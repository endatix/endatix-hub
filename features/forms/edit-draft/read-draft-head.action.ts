"use server";

import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { Result, toResult } from "@/lib/result";
import { editorDrafts } from "./draft-access.server";

/** The draft as the server holds it now, for the editor who opened the form. */
export async function readDraftHeadAction(
  formId: string,
  scope: string,
): Promise<Result<FormDraft>> {
  const access = await editorDrafts(formId, scope);
  if (!("drafts" in access)) return Result.error(access.message);
  return toResult(await access.drafts.get(formId), {
    fallbackMessage:
      "Could not read the server version. Your changes are kept. Try again.",
    logMessage: "Form draft read failed.",
    loggerName: "forms.draft",
  });
}
