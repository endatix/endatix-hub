import { authorization, Permissions } from "@/features/auth/authorization";
import { loadWorkspaceForm } from "@/features/forms/form-workspace/load-workspace-form.server";
import { FormLoadError } from "@/features/forms/form-workspace/ui/form-load-error";
import { WebhookEndpointsSection } from "@/features/integrations/manage-webhooks/webhook-endpoints-section";
import type { PagedSearchParams } from "@/lib/list-page/parse-paged-search-params";
import { WebhookWorkspace } from "@/features/integrations/ui/webhook-workspace";
import { Result } from "@/lib/result";

export default async function FormWebhooks({
  params,
  searchParams,
}: Readonly<{ params: Promise<{ formId: string }>; searchParams: Promise<PagedSearchParams> }>) {
  const { requireAllPermissions } = await authorization();
  await requireAllPermissions([Permissions.Access.Hub, Permissions.Forms.Edit]);
  const form = await loadWorkspaceForm((await params).formId, "connect");
  if (Result.isError(form)) return <FormLoadError result={form} />;
  return (
    <WebhookWorkspace scope="form">
      <WebhookEndpointsSection formId={form.value.id} query={await searchParams} />
    </WebhookWorkspace>
  );
}
