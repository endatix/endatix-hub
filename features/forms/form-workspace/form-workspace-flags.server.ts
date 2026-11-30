import { formAnalyticsFlag, personalizationFlag } from "@/lib/feature-flags";
import type { FormWorkspaceFlags } from "./form-workspace-sections";
import { authorization, Permissions } from "@/features/auth/authorization";

export async function getFormWorkspaceFlags(): Promise<FormWorkspaceFlags> {
  const [analytics, audience, edit] = await Promise.all([
    formAnalyticsFlag(),
    personalizationFlag(),
    authorization().then((auth) =>
      auth.checkPermission(Permissions.Forms.Edit),
    ),
  ]);
  return { analytics, audience, connect: edit.success };
}
