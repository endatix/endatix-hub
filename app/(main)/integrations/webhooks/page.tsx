import { authorization, Permissions } from "@/features/auth/authorization";
import {
  TenantManagedWebhooks,
  WebhooksUnavailable,
} from "@/features/integrations/ui/webhook-notice";
import { WebhookWorkspace } from "@/features/integrations/ui/webhook-workspace";

export default async function TenantWebhooks() {
  const { requireHubAccess, checkPermission } = await authorization();
  await requireHubAccess();
  const access = await checkPermission(Permissions.Tenant.ManageSettings);
  return (
    <WebhookWorkspace scope="tenant">
      {access.success ? <WebhooksUnavailable /> : <TenantManagedWebhooks />}
    </WebhookWorkspace>
  );
}
