"use client";

import type { RefObject } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { DiscardDraft, DiscardView } from "../use-discard-draft";

type DiscardDialogProps = {
  discarding: DiscardDraft;
  /** Gets the focus back; the menu item that opened the dialog is gone. */
  trigger: RefObject<HTMLButtonElement | null>;
};

const TITLE = "Discard the unpublished changes?";

function copyFor(view: DiscardView) {
  switch (view.step) {
    case "asking":
    case "discarding":
      return {
        title: TITLE,
        description: `The draft goes back to v${view.head.activeNumber}, the live version. Every change saved since then is removed, also those of other editors. You can't undo this. The live form does not change.`,
      };
    case "moved":
      if (!view.head.hasUnpublishedChanges)
        return {
          title: "The draft already matches the live form",
          description:
            "There is nothing left to discard. Load the saved draft to go on from it.",
        };
      return {
        title: "The draft or the live form has changed",
        description:
          "It was saved or published after you opened it, so nothing was discarded. Load the saved draft to see what is in it now.",
      };
    case "failed":
      return {
        title: "The changes were not discarded",
        description: view.message,
      };
    default:
      return { title: TITLE, description: "Reading the draft…" };
  }
}

function NextStep({
  discarding,
}: Readonly<Pick<DiscardDialogProps, "discarding">>) {
  const { view, open, confirm, reload } = discarding;
  if (view.step === "moved")
    return <Button onClick={() => void reload()}>Load the saved draft</Button>;
  if (view.step === "failed")
    return <Button onClick={() => void open()}>Try again</Button>;
  return (
    <Button
      variant="destructive"
      disabled={view.step !== "asking"}
      onClick={() => void confirm()}
    >
      {view.step === "discarding" ? "Discarding…" : "Discard changes"}
    </Button>
  );
}

/** Asks before the draft goes back to the live form. */
export function DiscardDialog({
  discarding,
  trigger,
}: Readonly<DiscardDialogProps>) {
  const { view, close } = discarding;
  const isDiscarding = view.step === "discarding";
  const { title, description } = copyFor(view);
  return (
    <AlertDialog
      open={view.step !== "closed"}
      onOpenChange={(isOpen) => {
        if (!isOpen && !isDiscarding) close();
      }}
    >
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          trigger.current?.focus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription aria-live="polite">
            {description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDiscarding}>Cancel</AlertDialogCancel>
          <NextStep discarding={discarding} />
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
