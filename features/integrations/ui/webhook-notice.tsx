import { LockKeyhole } from "lucide-react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
} from "@/components/ui/empty";

export function TenantManagedWebhooks() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia>
          <LockKeyhole aria-hidden />
        </EmptyMedia>
        <EmptyDescription>
          Tenant webhooks, signing secrets and delivery logs are managed by
          tenant admins.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

export function WebhooksUnavailable() {
  return (
    <p className="text-muted-foreground">
      Webhook endpoint management is unavailable.
    </p>
  );
}

export function NoWebhookEvents() {
  return (
    <p className="text-muted-foreground">
      No webhook events are available from the API, so endpoints can’t be added.
    </p>
  );
}
