"use client";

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
}

/** Says what a full recompile changes, and what it leaves alone, before it starts. */
export function FullRecompileConfirm({
  open,
  onConfirm,
  onCancel,
}: Readonly<FullRecompileConfirmProps>) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Run a full recompile?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="grid gap-2">
              <p>
                The reporting schema is rebuilt from the current form, so
                historical columns and category IDs may change in later exports.
              </p>
              <p>
                All completed and incomplete submissions are then processed
                again. Original answers are not changed.
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>
            Run full recompile
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
