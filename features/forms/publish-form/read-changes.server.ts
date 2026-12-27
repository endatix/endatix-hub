import "server-only";

import { Permissions } from "@/features/auth/authorization";
import { ApiResult, type ApiError } from "@/lib/endatix-api/shared/api-result";
import { Result, toResult } from "@/lib/result";
import { designerForms } from "../edit-draft/designer-access.server";
import type { ChangesReply, ChangesView } from "./changes-reply";
import { listChanges } from "./draft-changes";
import { jsonChanges } from "./json-changes.server";

const UNREADABLE = "Could not load the changes.";

export const isChangesView = (view: string | null): view is ChangesView =>
  view === "list" || view === "json";

/** A failure of the API is logged, and its own words stay on the server. */
function refusedRead(refused: ApiError): ApiError {
  const failure = toResult(refused, {
    fallbackMessage: UNREADABLE,
    logMessage: "Draft comparison failed.",
    loggerName: "forms.publish",
  });
  const message = Result.isError(failure) ? failure.message : UNREADABLE;
  return { ...refused, error: { ...refused.error, message } };
}

const versionOf = (eTag: string) =>
  eTag.replace(/^W\//, "").replaceAll('"', "");

/** What publishing the saved draft would change. */
export async function readChanges(
  formId: string,
  view: ChangesView,
): Promise<ApiResult<ChangesReply<ChangesView>>> {
  const access = await designerForms(
    Permissions.Forms.View,
    "You don't have permission to view this form.",
  );
  if (!("forms" in access))
    return access.needsSignIn
      ? ApiResult.authError(access.message)
      : ApiResult.forbiddenError(access.message);
  const compared = await access.forms.drafts.compare(formId);
  if (!compared.success) return refusedRead(compared);
  const { eTag, baselineToken } = compared.data;
  const draft = { version: versionOf(eTag), baselineToken };
  if (view === "json") {
    const changes = jsonChanges(compared.data) ?? null;
    return ApiResult.success({ draft, changes });
  }
  return ApiResult.success({ draft, changes: listChanges(compared.data) });
}
