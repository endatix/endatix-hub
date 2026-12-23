"use client";

import { useCallback, useState, type RefObject } from "react";
import { toast } from "@/components/ui/toast";
import { sameObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type { PublicationFinding } from "@/lib/endatix-api/forms/publication-types";
import { publishDraft } from "./publish-draft";
import {
  isConfirmed,
  liveName,
  proofsOf,
  viewAfter,
  type PublishView,
} from "./publish-view";
import { useOnePublish, usePublishDialog } from "./use-publish-dialog";
import { useStart } from "./use-publish-start";
import { useUnmountSignal } from "./use-unmount-signal";

type PublishFormOptions = {
  formId: string;
  /** The draft as last saved from this canvas. */
  latest: RefObject<FormDraft>;
  /** Saves unsaved edits; `false` when they were not saved. Edits made meanwhile wait for `release`. */
  save: () => Promise<boolean>;
  /** Edits made from now on wait for `release`. */
  hold: () => void;
  release: () => void;
  /** The author has edits that are not saved. */
  isUnsaved: boolean;
  /** Whether the dialog is open, also before React renders it. */
  isShown: RefObject<boolean>;
  /** The author must first choose a draft, so the one the dialog asks about may not be it. */
  isPaused: boolean;
  onStale: (head: FormDraft, mayFinish: boolean) => void;
  /** `published` is the draft respondents get now; `undefined` when this publish made none live. */
  onEnded: (published: FormDraft | undefined) => Promise<void>;
  onHubUpdated: () => void;
};

const EARLIER_MAY_FINISH = "Your earlier publish may still finish.";
const SAVED_SINCE =
  "You saved newer changes after this publish started. Publish again to check them.";

type PublishRunOptions = Pick<
  PublishFormOptions,
  "formId" | "latest" | "isShown" | "onStale" | "onEnded" | "onHubUpdated"
> & {
  dialog: ReturnType<typeof usePublishDialog>;
  /** The start was answered. */
  onStarted: () => void;
};

/** Says how a publish ended, in the dialog or, after it was closed, in a toast. */
function usePublishReport({
  latest,
  isShown,
  onStale,
  dialog: { setView, show, dismiss },
}: Pick<PublishRunOptions, "latest" | "isShown" | "onStale" | "dialog">) {
  const report = useCallback(
    (next: PublishView) => {
      setView(next);
      // Success does not interrupt an author who went back to editing, unless work was left undone.
      const isDone = next.step === "live" && next.run.status !== "failed";
      if (isDone && !isShown.current)
        toast.success(`${liveName(next.run)} is live`);
      else show(true);
    },
    [setView, isShown, show],
  );

  const reportStale = useCallback(
    (moved: FormDraft, draft: FormDraft, mayFinish: boolean) => {
      if (!sameObservation(moved, latest.current)) {
        dismiss();
        return onStale(moved, mayFinish);
      }
      report(
        mayFinish
          ? {
              step: "unconfirmed",
              message: `${SAVED_SINCE} ${EARLIER_MAY_FINISH}`,
              draft,
            }
          : { step: "failed", message: SAVED_SINCE, draft },
      );
    },
    [latest, report, dismiss, onStale],
  );

  return { report, reportStale };
}

type PublishTry = {
  draft: FormDraft;
  /** The warnings the author accepted. */
  accepted?: PublicationFinding[];
  note: string;
};

/** Publishes one draft and reports the end; `true` when the new version carries the note. */
function usePublishRun(options: PublishRunOptions) {
  const { formId, onStarted, onEnded, onHubUpdated } = options;
  const { showStatus } = options.dialog;
  const { report, reportStale } = usePublishReport(options);
  const signal = useUnmountSignal();
  return useCallback(
    async ({ draft, accepted = [], note }: PublishTry) => {
      const outcome = await publishDraft({
        formId,
        draft,
        proofs: proofsOf(accepted),
        note: note || undefined,
        signal: signal(),
        onStarted,
        onStatus: showStatus,
      });
      if (signal().aborted) return;
      if (outcome.kind === "stale")
        return reportStale(outcome.head, draft, !!outcome.mayFinish);
      const next = viewAfter(outcome, draft, note);
      if (outcome.kind === "ended")
        await onEnded(next.step === "live" ? draft : undefined);
      else if (outcome.isHubUpdated) onHubUpdated();
      report(next);
      return next.step === "live" && !!next.isNoteSaved;
    },
    [
      formId,
      signal,
      onStarted,
      showStatus,
      reportStale,
      report,
      onEnded,
      onHubUpdated,
    ],
  );
}

/** Publishes the draft this designer saved and reports how it ended, also after the dialog was closed. */
export function usePublishForm(options: PublishFormOptions) {
  const { latest, save, hold, release, isShown, isUnsaved, isPaused } = options;
  const dialog = usePublishDialog(isShown, isPaused);
  const { isOpen, view, setView, show, open, dismiss } = dialog;
  const once = useOnePublish(setView);
  const { begin, end, ...starting } = useStart(release);
  const publishOne = usePublishRun({ ...options, dialog, onStarted: end });
  /** Kept through every try, until a version carries it. */
  const [note, setNote] = useState("");
  const run = async (draft: FormDraft, accepted?: PublicationFinding[]) => {
    const isNoteSaved = await publishOne({
      draft,
      accepted,
      note: note.trim(),
    });
    if (isNoteSaved) setNote("");
  };

  /** Publishes what the author confirmed. Every button goes through here: a draft they were not asked about is asked first. */
  const publish = () => {
    if (!isConfirmed(view, latest.current, isUnsaved)) return open();
    void once(async () => {
      begin();
      try {
        if (await save()) return await run(latest.current);
        dismiss();
      } finally {
        end();
      }
    });
  };

  /** Publishes the same saved draft again, with the warnings the author accepted. */
  const publishAnyway = (draft: FormDraft, accepted: PublicationFinding[]) =>
    once(async () => {
      begin();
      hold();
      try {
        await run(draft, accepted);
      } finally {
        end();
      }
    });

  const close = useCallback(() => show(false), [show]);

  return {
    isOpen,
    view,
    open,
    close,
    publish,
    publishAnyway,
    note,
    setNote,
    ...starting,
  };
}

export type PublishForm = ReturnType<typeof usePublishForm>;
