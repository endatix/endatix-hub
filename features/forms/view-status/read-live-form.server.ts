import "server-only";

import { Permissions } from "@/features/auth/authorization";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import type { Form } from "@/types";
import {
  designerForms,
  refusedAccess,
  type DesignerOwner,
} from "../edit-draft/designer-access.server";
import { failedRead } from "../publish-form/failed-read.server";

/** The form as respondents have it now. */
export async function readLiveForm(
  owner: DesignerOwner,
): Promise<ApiResult<Form>> {
  const access = await designerForms(
    Permissions.Forms.View,
    "You don't have permission to view this form.",
    owner,
    "see the live form",
  );
  if (!("forms" in access)) return refusedAccess(access);
  const read = await access.forms.get(owner.formId);
  return read.success ? read : failedRead(read, "Live form read failed.");
}
