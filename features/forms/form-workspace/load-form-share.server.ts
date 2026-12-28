import { authorization, Permissions } from "@/features/auth/authorization";
import type { FormShare } from "@/features/forms/share-form";
import { formRoutes } from "@/lib/routes/form-routes";
import { getWorkspaceForm } from "./load-workspace-form.server";

/** Who can open the form, and where someone may change that: the settings with forms.edit, the designer when they may also publish. */
export async function loadFormShare(formId: string): Promise<FormShare> {
  const { checkPermission } = await authorization();
  const [form, edit, publish] = await Promise.all([
    getWorkspaceForm(formId),
    checkPermission(Permissions.Forms.Edit),
    checkPermission(Permissions.Forms.Publish),
  ]);
  return {
    access: form.success
      ? {
          isPublic: form.data.isPublic,
          isEnabled: form.data.isEnabled,
          publishedAt: form.data.publishedAt,
        }
      : null,
    ...(edit.success && { settingsHref: formRoutes.settings(formId) }),
    ...(edit.success &&
      publish.success && { designerHref: formRoutes.design(formId) }),
  };
}
