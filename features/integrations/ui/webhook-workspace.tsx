import type { ReactNode } from "react";
import PageTitle from "@/components/headings/page-title";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

type Props = { scope: "form" | "tenant"; children: ReactNode };

function WorkspaceTabs({ scope }: Pick<Props, "scope">) {
  const tenant = scope === "tenant";
  return (
    <TabsList variant="line" aria-label={tenant ? "Workspace integrations" : "Form connections"}>
      <TabsTrigger value="catalog" disabled>{tenant ? "Catalog" : "Integrations"}</TabsTrigger>
      {tenant && <TabsTrigger value="connections" disabled>Connections</TabsTrigger>}
      <TabsTrigger value="webhooks">Webhooks</TabsTrigger>
    </TabsList>
  );
}

export function WebhookWorkspace({ scope, children }: Readonly<Props>) {
  const tenant = scope === "tenant";
  return (
    <div className="container flex flex-col gap-4 py-6">
      <PageTitle title={tenant ? "Integrations" : "Connect"} className="text-2xl" />
      {tenant && (
        <p className="text-muted-foreground">
          Connect this workspace to other tools.
        </p>
      )}
      <Tabs value="webhooks">
        <WorkspaceTabs scope={scope} />
        <TabsContent value="webhooks" className="py-4">
          {children}
        </TabsContent>
      </Tabs>
    </div>
  );
}
