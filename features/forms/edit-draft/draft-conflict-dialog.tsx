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
import { savedBy, UNNAMED } from "./draft-editor";
import type { OpenFormDraft } from "./use-form-draft";
import { whenEdited } from "./when-edited";

type DraftConflictDialogProps = {
  /** Without `keepMine` there is no version of one's own to keep. */
  conflict: OpenFormDraft["conflict"];
  myUserId: string | undefined;
};

const MAY_FINISH = "Your earlier publish may still finish.";
const MOVED = "The draft changed elsewhere";

/** Who saved the other draft, as far as that is known. */
function whoSaved({ conflict, myUserId }: DraftConflictDialogProps) {
  const { theirs } = conflict;
  const by = theirs ? savedBy(theirs, myUserId) : "unknown";
  if (by === "me")
    return "You saved this form's draft in another tab after you opened it here.";
  if (by === "system")
    return "This form's draft was saved again after you opened it.";
  const saved = `${theirs?.lastModifiedByName ?? UNNAMED} saved this form's draft after you opened it`;
  return by === "other"
    ? `${saved}.`
    : `${saved}, or you saved it in another tab.`;
}

function copyFor(props: DraftConflictDialogProps) {
  const { isUnreplayable, mayFinish, keepMine } = props.conflict;
  if (!keepMine)
    return {
      title: MOVED,
      description: `${whoSaved(props)} ${mayFinish ? MAY_FINISH : "Nothing was published."} Load the saved draft to see what you would publish.`,
    };
  if (isUnreplayable)
    return {
      title: "Your last changes could not be saved step by step",
      description:
        "Your version is still on screen. Save it as a whole, or go back to the draft as it was last saved; the other one is lost.",
    };
  const finishing = mayFinish ? `${MAY_FINISH} ` : "";
  return {
    title: MOVED,
    description: `${whoSaved(props)} Your version is still on screen and nothing was overwritten. ${finishing}Choose which one to keep; the other one is lost.`,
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
export function DraftConflictDialog(props: Readonly<DraftConflictDialogProps>) {
  const { conflict } = props;
  const canKeep = !!conflict.keepMine;
  const { title, description } = copyFor(props);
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
