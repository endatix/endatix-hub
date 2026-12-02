"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty";
import { ChangeDialog } from "./change-dialog";
import { EndpointTable } from "./endpoint-table";
import { SigningSecretDialog } from "./signing-secret-dialog";
import type { EndpointDialog, EndpointRow, SecretReceipt, SubmitChange } from "./types";

type Props = {
  scope: "form" | "tenant";
  endpoints: EndpointRow[];
  events: readonly string[];
  submit: SubmitChange;
};

function PanelHeader({ scope, add }: { scope: Props["scope"]; add: () => void }) {
  const form = scope === "form";
  const description = form
    ? "Receive events from this form, in addition to tenant webhooks."
    : "Receive events from every form in this workspace.";
  return (
    <header className="flex items-center justify-between gap-4">
      <div>
        <h2 className="font-semibold">{form ? "Form webhooks" : "Webhooks"}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <Button onClick={add}>Add endpoint</Button>
    </header>
  );
}

function EmptyEndpoints() {
  return (
    <Empty><EmptyHeader>
      <EmptyTitle>No endpoints yet</EmptyTitle>
      <EmptyDescription>Add an endpoint to start receiving events.</EmptyDescription>
    </EmptyHeader></Empty>
  );
}

type Overlay = EndpointDialog | { kind: "secret"; receipt: SecretReceipt } | null;

export function WebhookPanel({ scope, endpoints, events, submit }: Readonly<Props>) {
  const [overlay, setOverlay] = useState<Overlay>(null);
  const close = () => setOverlay(null);
  function done(receipt: SecretReceipt | null) {
    setOverlay(receipt === null ? null : { kind: "secret", receipt });
  }
  return (
    <section className="grid gap-4">
      <PanelHeader scope={scope} add={() => setOverlay({ kind: "create" })} />
      {endpoints.length ? <EndpointTable endpoints={endpoints} open={setOverlay} /> : <EmptyEndpoints />}
      {overlay?.kind === "secret" && <SigningSecretDialog receipt={overlay.receipt} close={close} />}
      {overlay && overlay.kind !== "secret" && (
        <ChangeDialog dialog={overlay} events={events} submit={submit} close={close} done={done} />
      )}
    </section>
  );
}
