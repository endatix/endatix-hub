import type { Route } from "next";
import { authorization, Permissions } from "@/features/auth/authorization";
import type { FormShare } from "@/features/forms/share-form";
import { getWorkspaceForm } from "./load-workspace-form.server";

/** Who can open the form, and where to change that for someone who may edit it. */
export async function loadFormShare(formId: string): Promise<FormShare> {
  const { checkPermission } = await authorization();
  const [form, edit] = await Promise.all([
    getWorkspaceForm(formId),
    checkPermission(Permissions.Forms.Edit),
  ]);
  return {
    access: form.success
      ? { isPublic: form.data.isPublic, isEnabled: form.data.isEnabled }
      : null,
    settingsHref: edit.success
      ? (`/forms/${formId}/settings` as Route)
      : undefined,
  };
}
