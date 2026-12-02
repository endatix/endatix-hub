import { authorization, Permissions } from "@/features/auth/authorization";
import {
  TenantManagedWebhooks,
} from "@/features/integrations/ui/webhook-notice";
import { WebhookWorkspace } from "@/features/integrations/ui/webhook-workspace";
import { WebhookEndpointsSection } from "@/features/integrations/manage-webhooks/webhook-endpoints-section";
import type { PagedSearchParams } from "@/lib/list-page/parse-paged-search-params";

export default async function TenantWebhooks({ searchParams }: Readonly<{ searchParams: Promise<PagedSearchParams> }>) {
  const { requireHubAccess, checkPermission } = await authorization();
  await requireHubAccess();
  const access = await checkPermission(Permissions.Tenant.ManageSettings);
  return (
    <WebhookWorkspace scope="tenant" managedByAdmins={!access.success}>
      {access.success ? <WebhookEndpointsSection formId={null} query={await searchParams} /> : <TenantManagedWebhooks />}
    </WebhookWorkspace>
  );
}
