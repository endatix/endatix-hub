"use client";

import { useEffect, useRef, type RefObject } from "react";
import { PendingButton } from "@/components/common/pending-button";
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
        description: `${view.isUnsure ? "An earlier discard was not confirmed and may still go through. " : ""}The draft goes back to v${view.head.activeNumber}, the live version. Every change saved since then is removed, also those of other editors. The JSON text you kept for this form is deleted too. You can't undo this. The live form does not change.`,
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
        description: `${view.isUnsure ? "It was saved or published since. Your changes may or may not be gone." : "It was saved or published after you opened it, so nothing was discarded."} Load the saved draft to see what is in it now.`,
      };
    case "unconfirmed":
      return {
        title: "We could not confirm the discard",
        description: view.message
          ? `${view.message} The changes may or may not be gone.`
          : "The server did not confirm it, so the changes may or may not be gone. Check the draft to see.",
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
    return (
      <PendingButton
        pending={!!view.isLoading}
        label="Load the saved draft"
        pendingLabel="Loading…"
        onClick={() => void reload()}
      />
    );
  if (view.step === "unconfirmed" || view.step === "failed")
    return view.isOutdated ? null : (
      <Button onClick={() => void open()}>
        {view.step === "failed" ? "Try again" : "Check the draft"}
      </Button>
    );
  return (
    <PendingButton
      variant="destructive"
      pending={view.step === "discarding"}
      disabled={view.step !== "asking"}
      label="Discard changes"
      pendingLabel="Discarding…"
      onClick={() => void confirm()}
    />
  );
}

const RESULTS = new Set<DiscardView["step"]>([
  "moved",
  "unconfirmed",
  "failed",
]);

/** It takes the focus from the button that a result replaces, so no key pressed for the question answers it. */
function StepTitle({
  step,
  title,
}: Readonly<{ step: DiscardView["step"]; title: string }>) {
  const heading = useRef<HTMLHeadingElement>(null);
  const isResult = RESULTS.has(step);
  useEffect(() => {
    if (isResult) heading.current?.focus();
  }, [isResult, title]);
  return (
    <AlertDialogTitle ref={heading} tabIndex={-1} className="outline-none">
      {title}
    </AlertDialogTitle>
  );
}

/** Asks before the draft goes back to the live form. */
export function DiscardDialog({
  discarding,
  trigger,
}: Readonly<DiscardDialogProps>) {
  const { view, close } = discarding;
  const isBusy = view.step === "discarding";
  const { title, description } = copyFor(view);
  return (
    <AlertDialog
      open={view.step !== "closed"}
      onOpenChange={(isOpen) => {
        if (!isOpen && !isBusy) close();
      }}
    >
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          trigger.current?.focus();
        }}
      >
        <AlertDialogHeader aria-live="polite">
          <StepTitle step={view.step} title={title} />
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isBusy}>
            {RESULTS.has(view.step) ? "Close" : "Cancel"}
          </AlertDialogCancel>
          <NextStep discarding={discarding} />
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
