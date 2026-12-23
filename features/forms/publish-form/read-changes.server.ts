import "server-only";

import { Permissions } from "@/features/auth/authorization";
import type { VersionedDraftComparison } from "@/lib/endatix-api/forms/draft-types";
import type { ApiError } from "@/lib/endatix-api/shared/api-result";
import { Result, toResult } from "@/lib/result";
import { designerForms } from "../edit-draft/designer-access.server";
import type { ChangesReply, ChangesView, ChangesViews } from "./changes-reply";
import { listChanges } from "./draft-changes";
import { jsonChanges } from "./json-changes.server";

const viewOf: {
  [TView in ChangesView]: (
    comparison: VersionedDraftComparison,
  ) => ChangesViews[TView];
} = {
  list: listChanges,
  json: (comparison) => jsonChanges(comparison) ?? null,
};

const UNREADABLE = "Could not load the changes.";

export const isChangesView = (view: string | null): view is ChangesView =>
  view === "list" || view === "json";

/** Why there is nothing to show. */
export type RefusedRead = { status: number; detail: string };

function refusedRead(error: ApiError): RefusedRead {
  const failure = toResult(error, {
    fallbackMessage: UNREADABLE,
    logMessage: "Draft comparison failed.",
    loggerName: "forms.publish",
  });
  const isMissing = error.error.details?.statusCode === 404;
  return {
    status: isMissing ? 404 : 502,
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
  return {
    draft: { version: versionOf(eTag), baselineToken },
    changes: viewOf[view](compared.data),
  };
}
