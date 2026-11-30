import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Result } from "@/lib/result/result";
import { WebhookFields } from "./endpoint-fields";
import type { EndpointChange, EndpointDialog, SubmitChange } from "./types";

const labels = {
  create: "Create",
  edit: "Save changes",
  rotate: "Rotate secret",
  disable: "Disable",
  enable: "Enable",
  delete: "Delete",
};
const descriptions = {
  create: "Choose where to send events and which events to send.",
  edit: "Choose where to send events and which events to send.",
  rotate: "Store the new signing secret and update your receiver.",
  disable: "This endpoint will stop receiving events.",
  enable: "This endpoint will receive new events again.",
  delete: "This endpoint will be permanently removed.",
};

function readChange(dialog: EndpointDialog, data: FormData): EndpointChange {
  const kind = dialog.kind;
  if (kind !== "create" && kind !== "edit")
    return { kind, id: dialog.endpoint.id, version: dialog.endpoint.version };
  const fields = {
    url: String(data.get("url")).trim(),
    description: String(data.get("description")).trim(),
    events: data.getAll("events").map(String),
  };
  if (kind === "create") return { kind, ...fields };
  return { kind, id: dialog.endpoint.id, version: dialog.endpoint.version, ...fields };
}

type Props = {
  dialog: EndpointDialog;
  events: readonly string[];
  submit: SubmitChange;
  close: () => void;
  done: (secret: string | null) => void;
};

function useSubmitChange({ dialog, submit, done }: Props) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const change = readChange(dialog, new FormData(event.currentTarget));
    if ("events" in change && !change.events.length)
      return setError("Select at least one event.");
    setError("");
    start(async () => {
      const result = await submit(change);
      if (Result.isError(result)) setError(result.message);
      else done(result.value);
    });
  }
  return { pending, error, onSubmit };
}

function ChangeForm({ props, state }: { props: Props; state: ReturnType<typeof useSubmitChange> }) {
  const { dialog, close, events } = props;
  const { kind } = dialog;
  return (
    <form onSubmit={state.onSubmit} className="grid gap-4">
      {kind === "create" && <WebhookFields events={events} />}
      {kind === "edit" && <WebhookFields initial={dialog.endpoint} events={events} />}
      {state.error && <p role="alert">{state.error}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={close} disabled={state.pending}>Cancel</Button>
        <Button type="submit" disabled={state.pending}>{labels[kind]}</Button>
      </DialogFooter>
    </form>
  );
}

export function ChangeDialog(props: Readonly<Props>) {
  const state = useSubmitChange(props);
  const { dialog, close } = props;
  const { kind } = dialog;
  const title = kind === "create" ? "Add endpoint" : labels[kind];
  function onOpenChange(open: boolean) {
    if (!open && !state.pending) close();
  }
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={!state.pending}>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {descriptions[kind]} {kind !== "create" && dialog.endpoint.url}
        </DialogDescription>
        <ChangeForm props={props} state={state} />
      </DialogContent>
    </Dialog>
  );
}
