import { useState, useTransition, type FormEvent, type MouseEvent } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import type { EndpointChange, EndpointDialog, SecretReceipt, SubmitChange } from "./types";

type FieldsDialog = Extract<EndpointDialog, { kind: "create" | "edit" }>;
type ConfirmDialog = Exclude<EndpointDialog, FieldsDialog>;

const fieldsCopy = {
  create: { title: "Add endpoint", action: "Create" },
  edit: { title: "Edit endpoint", action: "Save changes" },
};
const FIELDS_DESCRIPTION = "Payloads are signed with Standard Webhooks headers.";
const confirmCopy = {
  rotate: {
    title: "Rotate secret", action: "Rotate secret", destructive: false,
    description: "A new signing secret replaces the current one. Update your receiver with it.",
  },
  disable: {
    title: "Disable endpoint", action: "Disable", destructive: true,
    description: "Events will stop going to this URL until you enable it again.",
  },
  enable: {
    title: "Enable endpoint", action: "Enable", destructive: false,
    description: "New events will go to this URL again.",
  },
  delete: {
    title: "Delete endpoint", action: "Delete", destructive: true,
    description: "Events will stop going to this URL, and its signing secret stops working. This can’t be undone.",
  },
};

function readFields(dialog: FieldsDialog, data: FormData): EndpointChange {
  const fields = {
    url: String(data.get("url")).trim(),
    description: String(data.get("description")).trim(),
    events: data.getAll("events").map(String),
  };
  if (dialog.kind === "create") return { kind: "create", ...fields };
  return { kind: "edit", id: dialog.endpoint.id, version: dialog.endpoint.version, ...fields };
}

type Props = {
  dialog: EndpointDialog;
  events: readonly string[];
  submit: SubmitChange;
  close: () => void;
  done: (receipt: SecretReceipt | null) => void;
};

function useSubmitChange({ submit, done }: Pick<Props, "submit" | "done">) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  function run(change: EndpointChange) {
    if ("events" in change && !change.events.length) return setError("Select at least one event.");
    setError("");
    start(async () => {
      const result = await submit(change);
      if (Result.isError(result)) setError(result.message);
      else done(result.value);
    });
  }
  return { pending, error, run };
}

type State = ReturnType<typeof useSubmitChange>;

/** Dismissing the dialog is ignored while its change is in flight. */
function closeUnlessPending(close: () => void, pending: boolean) {
  return (open: boolean) => {
    if (!open && !pending) close();
  };
}

function ChangeError({ message }: Readonly<{ message: string }>) {
  if (!message) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

function FieldsFooter({ action, pending, close }: Readonly<{ action: string; pending: boolean; close: () => void }>) {
  return (
    <DialogFooter>
      <Button type="button" variant="outline" onClick={close} disabled={pending}>Cancel</Button>
      <Button type="submit" disabled={pending}>{action}</Button>
    </DialogFooter>
  );
}

function FieldsChange({ dialog, props, state }: Readonly<{ dialog: FieldsDialog; props: Props; state: State }>) {
  const copy = fieldsCopy[dialog.kind];
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    state.run(readFields(dialog, new FormData(event.currentTarget)));
  }
  return (
    <Dialog open onOpenChange={closeUnlessPending(props.close, state.pending)}>
      <DialogContent showCloseButton={!state.pending}>
        <DialogTitle>{copy.title}</DialogTitle>
        <DialogDescription>{FIELDS_DESCRIPTION}</DialogDescription>
        <form onSubmit={onSubmit} className="grid gap-4">
          <WebhookFields initial={dialog.kind === "edit" ? dialog.endpoint : undefined} events={props.events} />
          <ChangeError message={state.error} />
          <FieldsFooter action={copy.action} pending={state.pending} close={props.close} />
        </form>
      </DialogContent>
    </Dialog>
  );
}

type ConfirmCopy = (typeof confirmCopy)[ConfirmDialog["kind"]];

function ConfirmHeader({ copy, url }: Readonly<{ copy: ConfirmCopy; url: string }>) {
  return (
    <AlertDialogHeader>
      <AlertDialogTitle>{copy.title}</AlertDialogTitle>
      <AlertDialogDescription>
        {copy.description} <span className="break-all font-medium">{url}</span>
      </AlertDialogDescription>
    </AlertDialogHeader>
  );
}

type ConfirmFooterProps = { copy: ConfirmCopy; pending: boolean; confirm: (event: MouseEvent) => void };

function ConfirmFooter({ copy, pending, confirm }: Readonly<ConfirmFooterProps>) {
  return (
    <AlertDialogFooter>
      <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
      <AlertDialogAction onClick={confirm} disabled={pending} variant={copy.destructive ? "destructive" : "default"}>
        {copy.action}
      </AlertDialogAction>
    </AlertDialogFooter>
  );
}

function ConfirmChange({ dialog, props, state }: Readonly<{ dialog: ConfirmDialog; props: Props; state: State }>) {
  const copy = confirmCopy[dialog.kind];
  const { id, version, url } = dialog.endpoint;
  function onConfirm(event: MouseEvent) {
    event.preventDefault();
    state.run({ kind: dialog.kind, id, version });
  }
  return (
    <AlertDialog open onOpenChange={closeUnlessPending(props.close, state.pending)}>
      <AlertDialogContent>
        <ConfirmHeader copy={copy} url={url} />
        <ChangeError message={state.error} />
        <ConfirmFooter copy={copy} pending={state.pending} confirm={onConfirm} />
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ChangeDialog(props: Readonly<Props>) {
  const state = useSubmitChange(props);
  const { dialog } = props;
  if (dialog.kind === "create" || dialog.kind === "edit")
    return <FieldsChange dialog={dialog} props={props} state={state} />;
  return <ConfirmChange dialog={dialog} props={props} state={state} />;
}
