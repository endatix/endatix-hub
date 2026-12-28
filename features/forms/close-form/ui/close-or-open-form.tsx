"use client";

import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type MouseEvent,
  type RefObject,
} from "react";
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
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { Result } from "@/lib/result";
import { toActionFailure } from "@/lib/result/action-failure";
import type { Form } from "@/types";
import { setFormOpenAction } from "../set-form-open.action";

/** A dropped connection or a redeployed Hub rejects the call, and then nobody knows if it went through. */
const UNCONFIRMED =
  "No answer came back. Reload the page to see whether the form is open.";

type SetOpen = (isOpen: boolean, onDone?: () => void) => void;

function useSetFormOpen(formId: string): [boolean, SetOpen] {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const setOpen: SetOpen = (isOpen, onDone) =>
    startTransition(async () => {
      const result = await setFormOpenAction(formId, isOpen).catch(
        toActionFailure<void>(UNCONFIRMED),
      );
      if (Result.isError(result)) {
        toast.error(result.message);
        return;
      }
      toast.success(isOpen ? "The form is open" : "The form is closed");
      // Pending until the page shows the new state, so the old button can't be pressed again.
      startTransition(() => {
        onDone?.();
        router.refresh();
      });
    });
  return [isPending, setOpen];
}

/** A disabled button loses the focus. This gives it back, unless the person moved on. */
function useKeepFocus(
  button: RefObject<HTMLButtonElement | null>,
  isDisabled: boolean,
) {
  const wasDisabled = useRef(false);
  useEffect(() => {
    if (wasDisabled.current && !isDisabled && isNothingFocused())
      button.current?.focus();
    wasDisabled.current = isDisabled;
  }, [button, isDisabled]);
}

const isNothingFocused = () => document.activeElement === document.body;

type QuestionProps = {
  isOpen: boolean;
  isPending: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onConfirm: () => void;
  onClosed: () => void;
};

function CloseQuestion({
  isOpen,
  isPending,
  onOpenChange,
  onConfirm,
  onClosed,
}: Readonly<QuestionProps>) {
  const confirm = (event: MouseEvent) => {
    // Stays open until the API answers, so a refusal is read next to the question.
    event.preventDefault();
    onConfirm();
  };
  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={(next) => !isPending && onOpenChange(next)}
    >
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onClosed();
        }}
      >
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
          <AlertDialogAction disabled={isPending} onClick={confirm}>
            Close form
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * Closes an open form or opens a closed one. Only for a published form, and for someone who may publish.
 * Closing stops people who are answering, so it asks first. It is one button for both, which keeps the
 * keyboard focus when the state changes.
 */
export function CloseOrOpenForm({
  form,
}: Readonly<{ form: Pick<Form, "id" | "isEnabled"> }>) {
  const [isPending, setOpen] = useSetFormOpen(form.id);
  const [isAsking, setIsAsking] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useKeepFocus(button, isPending);
  const label = form.isEnabled ? "Close form" : "Open form";
  return (
    <>
      <Button
        ref={button}
        variant="outline"
        disabled={isPending}
        aria-haspopup={form.isEnabled ? "dialog" : undefined}
        onClick={() => (form.isEnabled ? setIsAsking(true) : setOpen(true))}
      >
        {label}
      </Button>
      <CloseQuestion
        isOpen={isAsking}
        isPending={isPending}
        onOpenChange={setIsAsking}
        onConfirm={() => setOpen(false, () => setIsAsking(false))}
        onClosed={() => button.current?.focus()}
      />
    </>
  );
}
