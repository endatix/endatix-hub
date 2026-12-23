import "server-only";

import { Permissions } from "@/features/auth/authorization";
import { formRoutes } from "@/lib/routes/form-routes";
import { designerForms } from "../edit-draft/designer-access.server";
import type { WhoCanOpen } from "./who-can-open";

/** Who can open the form, and where someone who may edit it can change that. */
export async function readWhoCanOpen(
  formId: string,
): Promise<WhoCanOpen | null> {
  const access = await designerForms(
    Permissions.Forms.View,
    "You don't have permission to view this form.",
  );
  if (!("forms" in access)) return null;
  const [form, canEdit] = await Promise.all([
    access.forms.get(formId),
    access.isAllowed(Permissions.Forms.Edit),
  ]);
  if (!form.success) return null;
  const { isEnabled, isPublic, limitOnePerUser = false } = form.data;
  return {
    access: { isEnabled, isPublic, limitOnePerUser },
    settingsHref: canEdit ? formRoutes.settings(formId) : undefined,
  };
}
