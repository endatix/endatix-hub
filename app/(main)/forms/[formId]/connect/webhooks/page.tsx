import { authorization, Permissions } from "@/features/auth/authorization";
import { loadWorkspaceForm } from "@/features/forms/form-workspace/load-workspace-form.server";
import { FormLoadError } from "@/features/forms/form-workspace/ui/form-load-error";
import { WebhooksUnavailable } from "@/features/integrations/ui/webhook-notice";
import { WebhookWorkspace } from "@/features/integrations/ui/webhook-workspace";
import { Result } from "@/lib/result";

export default async function FormWebhooks({
  params,
}: Readonly<{ params: Promise<{ formId: string }> }>) {
  const { requireAllPermissions } = await authorization();
  await requireAllPermissions([Permissions.Access.Hub, Permissions.Forms.Edit]);
  const form = await loadWorkspaceForm((await params).formId, "connect");
  if (Result.isError(form)) return <FormLoadError result={form} />;
  return (
    <WebhookWorkspace scope="form">
      <WebhooksUnavailable />
    </WebhookWorkspace>
  );
}
