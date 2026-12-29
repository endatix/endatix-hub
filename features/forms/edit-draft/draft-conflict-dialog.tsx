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
import type { OpenFormDraft } from "./use-form-draft";
import { whenEdited } from "./when-edited";

type DraftConflictDialogProps = {
  /** Without `keepMine` there is no version of one's own to keep. */
  conflict: OpenFormDraft["conflict"];
};

const MAY_FINISH = "Your earlier publish may still finish.";
const MOVED = "The draft changed elsewhere";

function copyFor({
  isUnreplayable,
  mayFinish,
  keepMine,
}: DraftConflictDialogProps["conflict"]) {
  if (!keepMine)
    return {
      title: MOVED,
      description: `Someone saved this form's draft after you opened it. ${mayFinish ? MAY_FINISH : "Nothing was published."} Load the saved draft to see what you would publish.`,
    };
  if (isUnreplayable)
    return {
      title: "Your last changes could not be saved step by step",
      description:
        "Your version is still on screen. Save it as a whole, or go back to the draft as it was last saved; the other one is lost.",
    };
  return {
    title: MOVED,
    description: `Someone saved this form's draft after you opened it, or you saved it in another tab. Your version is still on screen and nothing was overwritten. ${mayFinish ? `${MAY_FINISH} ` : ""}Choose which one to keep; the other one is lost.`,
  };
}

/** When each of the two was last changed, as far as that is known. */
function timesOf({ mineAt, theirsAt }: DraftConflictDialogProps["conflict"]) {
  return [
    mineAt && `Your version is from ${whenEdited(mineAt)}.`,
    theirsAt && `The saved draft is from ${whenEdited(theirsAt)}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Shown when a save cannot go on without the author. Nothing has been overwritten. */
export function DraftConflictDialog({
  conflict,
}: Readonly<DraftConflictDialogProps>) {
  const canKeep = !!conflict.keepMine;
  const { title, description } = copyFor(conflict);
  const times = timesOf(conflict);
  return (
    <AlertDialog
      open={conflict.isOpen}
      onOpenChange={(open) => {
        if (!open) conflict.close();
      }}
    >
      <AlertDialogContent className="sm:max-w-xl">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>
            {description}
            {times && <span className="mt-2 block">{times}</span>}
          </AlertDialogDescription>
          {conflict.problem && (
            <p role="alert" className="text-sm text-destructive">
              {conflict.problem}
            </p>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>
            {canKeep ? "Decide later" : "Cancel"}
          </AlertDialogCancel>
          <Button variant="outline" onClick={conflict.loadTheirs}>
            Load the saved draft
          </Button>
          {canKeep && (
            <Button onClick={conflict.keepMine}>Save my version</Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
