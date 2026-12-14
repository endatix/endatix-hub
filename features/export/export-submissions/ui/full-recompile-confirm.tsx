"use client";

import { useRef, useState, type RefObject } from "react";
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

interface FullRecompileConfirmProps {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Gets focus back when the confirmation closes; it opens without a Radix trigger. */
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}

/**
 * Puts the confirmation in front of the prepare action whenever Full
 * recompile is ticked; an ordinary prepare runs at once. Nothing starts while
 * a prepare runs, or from a click on a confirmation that is already closing.
 */
export function useFullRecompileConfirm(dialog: {
  busy: boolean;
  fullRecompile: boolean;
  handlePrepare: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const prepareRef = useRef<HTMLButtonElement>(null);
  const onConfirm = () => {
    if (!open || dialog.busy) return;
    setOpen(false);
    void dialog.handlePrepare();
  };
  const request = () => {
    if (dialog.busy) return;
    if (dialog.fullRecompile) setOpen(true);
    else void dialog.handlePrepare();
  };
  const confirm = { open, onConfirm, onCancel: () => setOpen(false) };
  return { request, confirm: { ...confirm, returnFocusRef: prepareRef } };
}

/** Says what a full recompile changes, and what it leaves alone, before it starts. */
export function FullRecompileConfirm({
  open,
  onConfirm,
  onCancel,
  returnFocusRef,
}: Readonly<FullRecompileConfirmProps>) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <AlertDialogContent onCloseAutoFocus={focusOnClose(returnFocusRef)}>
        <AlertDialogHeader>
          <AlertDialogTitle>Run a full recompile?</AlertDialogTitle>
          <RecompileConsequences />
        </AlertDialogHeader>
        <RecompileActions onConfirm={onConfirm} />
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Focuses `ref` instead of the missing trigger when the confirmation closes. */
const focusOnClose =
  (ref: RefObject<HTMLButtonElement | null>) => (event: Event) => {
    event.preventDefault();
    ref.current?.focus();
  };

function RecompileActions({ onConfirm }: Readonly<{ onConfirm: () => void }>) {
  return (
    <AlertDialogFooter>
      <AlertDialogCancel>Cancel</AlertDialogCancel>
      <AlertDialogAction onClick={onConfirm}>
        Run full recompile
      </AlertDialogAction>
    </AlertDialogFooter>
  );
}

function RecompileConsequences() {
  return (
    <AlertDialogDescription asChild>
      <div className="grid gap-2">
        <p>
          The reporting schema is rebuilt from the current form, so historical
          columns and category IDs may change in later exports.
        </p>
        <p>
          All completed and incomplete submissions are then processed again.
          Original answers are not changed. If any submission fails, exports
          stay unavailable until a rebuild succeeds.
        </p>
      </div>
    </AlertDialogDescription>
  );
}
