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

type DraftConflictDialogProps = {
  isOpen: boolean;
  /** Without it there is no version of one's own to keep. */
  canEdit: boolean;
  onKeepEditing: () => void;
  onLoadTheirs: () => void;
  onReplaceTheirs: () => void;
};

/** Shown when the draft was saved elsewhere since this designer read it. Nothing has been overwritten. */
export function DraftConflictDialog({
  isOpen,
  canEdit,
  onKeepEditing,
  onLoadTheirs,
  onReplaceTheirs,
}: Readonly<DraftConflictDialogProps>) {
  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onKeepEditing();
      }}
    >
      <AlertDialogContent className="sm:max-w-xl">
        <AlertDialogHeader>
          <AlertDialogTitle>The draft changed elsewhere</AlertDialogTitle>
          <AlertDialogDescription>
            {canEdit
              ? "Someone saved this form's draft after you opened it, or you saved it in another tab. Your version is still on screen and nothing was overwritten. Choose which one to keep; the other one is lost."
              : "Someone saved this form's draft after you opened it. Nothing was published. Load the saved draft to see what you would publish."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>
            {canEdit ? "Keep editing" : "Cancel"}
          </AlertDialogCancel>
          <Button variant="outline" onClick={onLoadTheirs}>
            Load the saved draft
          </Button>
          {canEdit && (
            <Button onClick={onReplaceTheirs}>Save my version</Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
