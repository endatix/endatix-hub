import "server-only";

import { Permissions } from "@/features/auth/authorization";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import {
  designerForms,
  type DesignerOwner,
  type Refused,
} from "../edit-draft/designer-access.server";
import type { ChangesReply, ChangesView } from "./changes-reply";
import { listChanges } from "./draft-changes";
import { failedRead } from "./failed-read.server";
import { jsonChanges } from "./json-changes.server";

export const isChangesView = (view: string | null): view is ChangesView =>
  view === "list" || view === "json";

const refusedAccess = ({ message, needsSignIn }: Refused): ApiResult<never> =>
  needsSignIn
    ? ApiResult.authError(message)
    : ApiResult.forbiddenError(message);

const versionOf = (eTag: string) =>
  eTag.replace(/^W\//, "").replaceAll('"', "");

/** What publishing the saved draft would change. */
export async function readChanges(
  owner: DesignerOwner,
  view: ChangesView,
): Promise<ApiResult<ChangesReply<ChangesView>>> {
  const access = await designerForms(
    Permissions.Forms.View,
    "You don't have permission to view this form.",
    owner,
    "see its changes",
  );
  if (!("forms" in access)) return refusedAccess(access);
  const compared = await access.forms.drafts.compare(owner.formId);
  if (!compared.success)
    return failedRead(compared, "Draft comparison failed.");
  const { eTag, baselineToken } = compared.data;
  const draft = { version: versionOf(eTag), baselineToken };
  const changes =
    view === "json"
      ? (jsonChanges(compared.data) ?? null)
      : listChanges(compared.data);
  return ApiResult.success({ draft, changes });
}
