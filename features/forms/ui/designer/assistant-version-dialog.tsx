"use client";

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

type AssistantVersionDialogProps = {
  isOpen: boolean;
  onKeepEdits: () => void;
  onReplaceEdits: () => void;
};

/** Shown when the assistant answers after the author changed the survey it was asked about. */
export function AssistantVersionDialog({
  isOpen,
  onKeepEdits,
  onReplaceEdits,
}: Readonly<AssistantVersionDialogProps>) {
  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onKeepEdits();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Replace your edits with the assistant&apos;s version?
          </AlertDialogTitle>
          <AlertDialogDescription>
            You changed the form while the assistant was working, so its version
            does not include those edits. If you keep them, the assistant&apos;s
            version is not used. If you replace them, they are lost.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep my edits</AlertDialogCancel>
          <Button variant="destructive" onClick={onReplaceEdits}>
            Replace my edits
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
