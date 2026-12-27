import "server-only";

import { Permissions } from "@/features/auth/authorization";
import { ApiResult, type ApiError } from "@/lib/endatix-api/shared/api-result";
import { toResult } from "@/lib/result";
import {
  designerForms,
  type Refused,
} from "../edit-draft/designer-access.server";
import type { ChangesReply, ChangesView } from "./changes-reply";
import { listChanges } from "./draft-changes";
import { jsonChanges } from "./json-changes.server";

export const isChangesView = (view: string | null): view is ChangesView =>
  view === "list" || view === "json";

const refusedAccess = ({ message, needsSignIn }: Refused): ApiResult<never> =>
  needsSignIn
    ? ApiResult.authError(message)
    : ApiResult.forbiddenError(message);

/** Logs the failure, unless it is one to expect. */
function refusedRead(refused: ApiError): ApiError {
  toResult(refused, {
    logMessage: "Draft comparison failed.",
    loggerName: "forms.publish",
  });
  return refused;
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
  if (!("forms" in access)) return refusedAccess(access);
  const compared = await access.forms.drafts.compare(formId);
  if (!compared.success) return refusedRead(compared);
  const { eTag, baselineToken } = compared.data;
  const draft = { version: versionOf(eTag), baselineToken };
  const changes =
    view === "json"
      ? (jsonChanges(compared.data) ?? null)
      : listChanges(compared.data);
  return ApiResult.success({ draft, changes });
}
