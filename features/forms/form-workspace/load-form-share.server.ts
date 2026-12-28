import { authorization, Permissions } from "@/features/auth/authorization";
import type { FormShare } from "@/features/forms/share-form";
import { formRoutes } from "@/lib/routes/form-routes";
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
      ? {
          isPublic: form.data.isPublic,
          isEnabled: form.data.isEnabled,
          publishedAt: form.data.publishedAt,
        }
      : null,
    ...(edit.success && {
      settingsHref: formRoutes.settings(formId),
      designerHref: formRoutes.design(formId),
    }),
  };
}
