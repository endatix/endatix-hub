import "server-only";

import { Permissions } from "@/features/auth/authorization";
import type { VersionedDraftComparison } from "@/lib/endatix-api/forms/draft-types";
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

export const isChangesView = (view: string | null): view is ChangesView =>
  view === "list" || view === "json";

const versionOf = (eTag: string) =>
  eTag.replace(/^W\//, "").replaceAll('"', "");

/** What publishing the saved draft would change. */
export async function readChanges(
  formId: string,
  view: ChangesView,
): Promise<Result<ChangesReply<ChangesView>>> {
  const access = await designerForms(
    Permissions.Forms.View,
    "You don't have permission to view this form.",
  );
  if (!("forms" in access)) return Result.error(access.message);
  const compared = toResult(await access.forms.drafts.compare(formId), {
    fallbackMessage: "Could not load the changes.",
    logMessage: "Draft comparison failed.",
    loggerName: "forms.publish",
  });
  if (Result.isError(compared)) return compared;
  const { eTag, baselineToken } = compared.value;
  return Result.success({
    draft: { version: versionOf(eTag), baselineToken },
    changes: viewOf[view](compared.value),
  });
}
