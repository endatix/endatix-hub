"use client";

import { useState, useTransition, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { Result } from "@/lib/result";
import type { Form } from "@/types";
import { setFormOpenAction } from "../set-form-open.action";

type SetOpen = (isOpen: boolean, onDone?: () => void) => void;

function useSetFormOpen(formId: string): [boolean, SetOpen] {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const setOpen: SetOpen = (isOpen, onDone) =>
    startTransition(async () => {
      const result = await setFormOpenAction(formId, isOpen);
      if (Result.isError(result)) {
        toast.error(result.message);
        return;
      }
      toast.success(isOpen ? "The form is open" : "The form is closed");
      onDone?.();
      router.refresh();
    });
  return [isPending, setOpen];
}

type ActionProps = { isPending: boolean; setOpen: SetOpen };

/** Closing stops people who are answering, so it asks first. Opening can be undone, so it does not. */
function CloseForm({ isPending, setOpen }: Readonly<ActionProps>) {
  const [isAsking, setIsAsking] = useState(false);
  const close = (event: MouseEvent) => {
    // Stays open until the API answers, so a refusal is read next to the question.
    event.preventDefault();
    setOpen(false, () => setIsAsking(false));
  };
  return (
    <AlertDialog
      open={isAsking}
      onOpenChange={(next) => !isPending && setIsAsking(next)}
    >
      <AlertDialogTrigger asChild>
        <Button variant="outline">Close form</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Close this form?</AlertDialogTitle>
          <AlertDialogDescription>
            Visitors read that the form is closed, and people who are answering
            now can&apos;t send their response. The responses and the links
            stay. You can open the form again at any time.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={isPending} onClick={close}>
            Close form
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function OpenForm({ isPending, setOpen }: Readonly<ActionProps>) {
  return (
    <Button
      variant="outline"
      disabled={isPending}
      onClick={() => setOpen(true)}
    >
      Open form
    </Button>
  );
}

/** Closes an open form or opens a closed one. Only for a published form, and for someone who may publish. */
export function CloseOrOpenForm({
  form,
}: Readonly<{ form: Pick<Form, "id" | "isEnabled"> }>) {
  const [isPending, setOpen] = useSetFormOpen(form.id);
  const Action = form.isEnabled ? CloseForm : OpenForm;
  return <Action isPending={isPending} setOpen={setOpen} />;
}
