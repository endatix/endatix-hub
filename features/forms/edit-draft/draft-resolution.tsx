"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Result, toActionFailure } from "@/lib/result";
import type {
  DraftAutosave,
  DraftView,
} from "@/lib/survey-features/draft-autosave/controller";
import { downloadText } from "@/lib/utils/files-download";
import type { EditorDraft } from "./load-designer-document.server";
import { readDraftHeadAction } from "./read-draft-head.action";

const UNREACHABLE =
  "Could not reach the server. Your changes are kept. Try again.";

/** Saves the author's own copy as a file, for when the server cannot take it. */
export function downloadLocalCopy(controller: DraftAutosave) {
  const text = controller.rawText ?? controller.localDocument;
  downloadText(text, "local-form-draft.json", "application/json");
}

const COPY = {
  outdated: {
    title: "This form changed elsewhere",
    description: "Load the latest saved version to continue editing.",
    theirs: "Load latest version",
    mine: undefined,
  },
  conflict: {
    title: "This form changed elsewhere",
    description:
      "Someone else saved this form while you were editing. Keep your version as the latest draft, or load theirs and drop your changes.",
    theirs: "Load server version",
    mine: "Keep mine",
  },
  recovery: {
    title: "Unsaved changes found",
    description:
      "This browser has changes that did not reach the server. Restore them, or use the server version.",
    theirs: "Use server version",
    mine: "Restore my changes",
  },
} as const;

function copyFor(status: DraftView["status"], hasLocalWork: boolean) {
  if (status === "recovery") return COPY.recovery;
  if (status !== "conflict") return undefined;
  return hasLocalWork ? COPY.conflict : COPY.outdated;
}

type DraftResolutionProps = {
  draft: EditorDraft;
  controller: DraftAutosave;
  view: DraftView;
  /** The author closed a conflict to decide later; editing stays paused. */
  onClose(): void;
};

/** Reads the server again before applying a choice, so the author never picks against a version they did not see. */
function useChoice({ draft, controller, view }: DraftResolutionProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const choose = async (keepLocal: boolean) => {
    setBusy(true);
    setError(undefined);
    const head = await readDraftHeadAction(draft.formId, draft.scope).catch(
      toActionFailure<DraftView["head"]>(UNREACHABLE),
    );
    if (Result.isSuccess(head))
      await controller.resolveReviewed(keepLocal, view.head, head.value);
    else setError(head.message);
    setBusy(false);
  };
  return { busy, error, choose };
}

type ResolutionActionsProps = {
  copy: { theirs: string; mine?: string };
  busy: boolean;
  choose(keepLocal: boolean): Promise<void>;
  controller: DraftAutosave;
};

function ResolutionActions({
  copy: { theirs, mine },
  busy,
  choose,
  controller,
}: Readonly<ResolutionActionsProps>) {
  return (
    <DialogFooter className="flex-wrap">
      {mine && (
        <>
          <Button variant="ghost" onClick={() => downloadLocalCopy(controller)}>
            Download my copy
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void choose(false)}
          >
            {theirs}
          </Button>
        </>
      )}
      <Button disabled={busy} onClick={() => void choose(!!mine)}>
        {mine ?? theirs}
      </Button>
    </DialogFooter>
  );
}

/** Asks which version to keep after a conflict or an interrupted session. Nothing is dropped without a choice. */
export function DraftResolution(props: Readonly<DraftResolutionProps>) {
  const { controller, view, onClose } = props;
  const { busy, error, choose } = useChoice(props);
  const { status } = view;
  const copy = copyFor(status, controller.hasLocalWork);
  if (!copy) return null;
  const closable = status === "conflict" && !busy;
  return (
    <Dialog open onOpenChange={(open) => !open && closable && onClose()}>
      <DialogContent showCloseButton={closable}>
        <DialogTitle>{copy.title}</DialogTitle>
        <DialogDescription>
          {view.message ?? copy.description}
        </DialogDescription>
        {copy.mine && controller.serverMoved && (
          <p className="text-sm text-muted-foreground">
            The server has a newer version. If you keep yours, theirs stays in
            the draft history.
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <ResolutionActions
          copy={copy}
          busy={busy}
          choose={choose}
          controller={controller}
        />
      </DialogContent>
    </Dialog>
  );
}
