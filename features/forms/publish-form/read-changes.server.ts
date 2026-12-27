import "server-only";

import { Permissions } from "@/features/auth/authorization";
import {
  ApiErrorType,
  type ApiError,
} from "@/lib/endatix-api/shared/api-result";
import { Result, toResult } from "@/lib/result";
import { designerForms } from "../edit-draft/designer-access.server";
import type { ChangesReply, ChangesView } from "./changes-reply";
import { listChanges } from "./draft-changes";
import { jsonChanges } from "./json-changes.server";

const UNREADABLE = "Could not load the changes.";

export const isChangesView = (view: string | null): view is ChangesView =>
  view === "list" || view === "json";

/** Any other refusal is the API's own failure. */
const STATUS_OF: Partial<Record<ApiErrorType, number>> = {
  [ApiErrorType.ValidationError]: 400,
  [ApiErrorType.AuthError]: 401,
  [ApiErrorType.ForbiddenError]: 403,
  [ApiErrorType.NotFoundError]: 404,
};

/** Why there is nothing to show. */
export type RefusedRead = { status: number; detail: string };

function refusedRead(error: ApiError): RefusedRead {
  const failure = toResult(error, {
    fallbackMessage: UNREADABLE,
    logMessage: "Draft comparison failed.",
    loggerName: "forms.publish",
  });
  return {
    status: STATUS_OF[error.error.type] ?? 502,
    detail: Result.isError(failure) ? failure.message : UNREADABLE,
  };
}

const versionOf = (eTag: string) =>
  eTag.replace(/^W\//, "").replaceAll('"', "");

/** What publishing the saved draft would change. */
export async function readChanges(
  formId: string,
  view: ChangesView,
): Promise<ChangesReply<ChangesView> | RefusedRead> {
  const access = await designerForms(
    Permissions.Forms.View,
    "You don't have permission to view this form.",
  );
  if (!("forms" in access))
    return { status: access.needsSignIn ? 401 : 403, detail: access.message };
  const compared = await access.forms.drafts.compare(formId);
  if (!compared.success) return refusedRead(compared);
  const { eTag, baselineToken } = compared.data;
  const draft = { version: versionOf(eTag), baselineToken };
  if (view === "json")
    return { draft, changes: jsonChanges(compared.data) ?? null };
  return { draft, changes: listChanges(compared.data) };
}
