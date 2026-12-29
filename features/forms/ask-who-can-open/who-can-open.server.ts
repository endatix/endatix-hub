import "server-only";

import { Permissions } from "@/features/auth/authorization";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { formRoutes } from "@/lib/routes/form-routes";
import {
  designerForms,
  refusedAccess,
  type DesignerOwner,
} from "../edit-draft/designer-access.server";
import { failedRead } from "../publish-form/failed-read.server";
import type { WhoCanOpen } from "./who-can-open";

/** Who can open the form, and where someone who may edit it can change that. */
export async function readWhoCanOpen(
  owner: DesignerOwner,
): Promise<ApiResult<WhoCanOpen>> {
  const access = await designerForms(
    Permissions.Forms.View,
    "You don't have permission to view this form.",
    owner,
    "see who can open it",
  );
  if (!("forms" in access)) return refusedAccess(access);
  const [form, canEdit] = await Promise.all([
    access.forms.get(owner.formId),
    access.isAllowed(Permissions.Forms.Edit),
  ]);
  if (!form.success)
    return failedRead(form, "Reading who can open a form failed.");
  const {
    isEnabled,
    isPublic,
    publishedAt,
    limitOnePerUser = false,
  } = form.data;
  return ApiResult.success({
    access: { isEnabled, isPublic, publishedAt, limitOnePerUser },
    settingsHref: canEdit ? formRoutes.settings(owner.formId) : undefined,
  });
}
