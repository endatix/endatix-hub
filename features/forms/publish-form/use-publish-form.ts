"use client";

import { useCallback, useRef, useState, type RefObject } from "react";
import { toast } from "@/components/ui/toast";
import { sameObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type {
  FormPublication,
  PublicationFinding,
} from "@/lib/endatix-api/forms/publication-types";
import { describeFormAccess } from "../share-form/form-access";
import {
  useFormAccess,
  type FormAccessSource,
} from "../ask-who-can-open/use-form-access";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import {
  followPublication,
  publishDraft,
  type PublishOutcome,
} from "./publish-draft";
import {
  isConfirmed,
  isDone,
  isLiveSince,
  liveTitle,
  proofsOf,
  viewAfter,
  type PublishView,
} from "./publish-view";
import { useColleaguesPublish } from "./use-colleagues-publish";
import { useFirstPublish, type FirstPublishOptions } from "./use-first-publish";
import { useOnePublish, usePublishDialog } from "./use-publish-dialog";
import { useOwnPublish } from "./use-own-publish";
import { useRunningPublication } from "./use-running-publication";
import { useStart } from "./use-publish-start";
import { useUnmountSignal } from "./use-unmount-signal";

type PublishFormOptions = FirstPublishOptions & {
  /** The designer that publishes. Must be stable. */
  owner: DesignerOwner;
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
  /** `published` is the draft respondents get now; `undefined` when it is not one this publish was about. */
  onEnded: (published: FormDraft | undefined) => Promise<unknown>;
  /** Reads what became of the draft, and returns it. The canvas keeps its survey. */
  readAgain: () => Promise<FormDraft>;
  onHubUpdated: () => void;
  /** Who can open the form was saved or read. Must be stable. */
  onAccess: (isPublic: boolean) => void;
};

const EARLIER_MAY_FINISH = "Your earlier publish may still finish.";
const SAVED_SINCE =
  "You saved newer changes after this publish started. Publish again to check them.";

type PublishRunOptions = Pick<
  PublishFormOptions,
  "owner" | "latest" | "isShown" | "onStale" | "onEnded" | "onHubUpdated"
> & {
  dialog: ReturnType<typeof usePublishDialog>;
  access: FormAccessSource;
  isFirstPublish: boolean;
  /** Some version of the form went live, this draft or another. */
  onFormPublished: () => void;
  /** The start was answered. */
  onStarted: () => void;
};

/** Says that the form is live, and who can open it when that can be read. */
async function announceLive(access: FormAccessSource, title: string) {
  const known = await access.read();
  toast.success(
    known
      ? { title, description: describeFormAccess(known.access).text }
      : title,
  );
}

/** Says how a publish ended, in the dialog or, after it was closed, in a toast. */
function usePublishReport({
  access,
  latest,
  isShown,
  onStale,
  dialog: { setView, show, dismiss },
}: Pick<
  PublishRunOptions,
  "access" | "latest" | "isShown" | "onStale" | "dialog"
>) {
  const report = useCallback(
    (next: PublishView) => {
      setView(next);
      // Success does not interrupt an author who went back to editing, unless work was left undone.
      const isClosed = !isShown.current;
      if (isDone(next) && isClosed) void announceLive(access, liveTitle(next));
      // Nor does a publish this author did not start.
      else if (next.isFollowed && isClosed) setView({ step: "confirm" });
      else show(true);
    },
    [access, setView, isShown, show],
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

/** The warnings the author accepted, and the draft they are about. */
export type CheckedDraft = { draft: FormDraft; findings: PublicationFinding[] };

/** A yes counts for the draft that was checked, not for one saved since. */
const acceptedFor = (draft: FormDraft, checked?: CheckedDraft) =>
  checked && sameObservation(checked.draft, draft) ? checked.findings : [];

type PublishTry = {
  draft: FormDraft;
  /** The warnings the author accepted. */
  accepted?: PublicationFinding[];
  note: string;
  /** Nobody has published the form before. */
  isFirst: boolean;
};

/** Takes in how a publication ended; `true` when the new version carries the note. */
function useSettle(options: PublishRunOptions) {
  const { onEnded, onHubUpdated, onFormPublished } = options;
  const { report, reportStale } = usePublishReport(options);
  return useCallback(
    async (
      outcome: PublishOutcome,
      {
        draft,
        note,
        isFirst,
      }: Pick<PublishTry, "draft" | "isFirst"> & { note?: string },
      by: Pick<PublishView, "isOwn" | "isFollowed">,
    ) => {
      if (outcome.kind === "stale") {
        const { head, mayFinish } = outcome;
        if (!isLiveSince(draft, head))
          return reportStale(head, draft, !!mayFinish);
        // At version 0 a publish moves the draft's token, though nobody changed the draft.
        onFormPublished();
        await onEnded(draft);
        return report({ step: "alreadyLive", number: head.activeNumber });
      }
      const next = viewAfter(outcome, draft, note, isFirst);
      if ("run" in next && (next.step === "live" || next.run.committedAt))
        onFormPublished();
      if (outcome.kind === "ended")
        await onEnded(next.step === "live" ? draft : undefined);
      else if (outcome.isHubUpdated) onHubUpdated();
      report({ ...next, ...by });
      return next.step === "live" && !!next.isNoteSaved;
    },
    [reportStale, report, onEnded, onHubUpdated, onFormPublished],
  );
}

/** Publishes one draft, or follows a publication that is already running, and reports the end. */
function usePublishRun(options: PublishRunOptions) {
  const { owner, latest, onStarted, isFirstPublish } = options;
  const { showStatus } = options.dialog;
  const settle = useSettle(options);
  const signal = useUnmountSignal();
  const { mayBeOwn, track } = useOwnPublish();
  const publishOne = async ({
    draft,
    accepted = [],
    note,
    isFirst,
  }: PublishTry) => {
    const { outcome, isOwn } = await track(draft, () =>
      publishDraft({
        owner,
        draft,
        proofs: proofsOf(accepted),
        note: note || undefined,
        signal: signal(),
        onStarted,
        onStatus: showStatus,
      }),
    );
    return (
      !signal().aborted && settle(outcome, { draft, note, isFirst }, { isOwn })
    );
  };
  /** `asked`: the draft as it was when the author opened Publish. */
  const followOne = async (
    { id, status }: FormPublication,
    asked: FormDraft,
  ) => {
    // At version 0 the publication itself moves the token of the draft it names.
    const isSame = asked.version === latest.current.version;
    const draft = isSame ? asked : latest.current;
    showStatus(status);
    const outcome = await followPublication(
      { owner, signal: signal(), onStatus: showStatus },
      id,
    );
    if (!signal().aborted) {
      await settle(
        outcome,
        { draft, isFirst: isFirstPublish },
        { isOwn: mayBeOwn(draft), isFollowed: true },
      );
    }
  };
  return { publishOne, followOne };
}

/** Publishes the draft this designer saved and reports how it ended, also after the dialog was closed. */
export function usePublishForm(options: PublishFormOptions) {
  const { owner, latest, save, hold, release } = options;
  const { isShown, isUnsaved, isPaused } = options;
  const dialog = usePublishDialog(isShown, isPaused);
  const access = useFormAccess(owner, options.onAccess);
  const { isOpen, view, setView, show, dismiss } = dialog;
  const lookup = useRunningPublication(owner);
  const findColleagues = useColleaguesPublish({ ...options, setView });
  const once = useOnePublish(setView);
  const { begin, end, ...starting } = useStart(release);
  const { isFirstPublish, isFirstFor, onFormPublished } =
    useFirstPublish(options);
  const { publishOne, followOne } = usePublishRun({
    ...options,
    dialog,
    access,
    isFirstPublish,
    onFormPublished,
    onStarted: end,
  });
  /** Kept through every try, until a version carries it. */
  const [note, setNote] = useState("");
  /** Kept for "Try again", which publishes the same draft. */
  const lastYes = useRef<CheckedDraft>(undefined);
  const run = async (
    draft: FormDraft,
    accepted?: PublicationFinding[],
    isFirst = isFirstPublish,
  ) => {
    const isNoteSaved = await publishOne({
      draft,
      accepted,
      note: note.trim(),
      isFirst,
    });
    if (isNoteSaved) setNote("");
  };

  /** Opens the question, or a publication of this form that is already running: this author's or another's. */
  const open = async () => {
    dialog.open();
    if (view.step === "publishing") return;
    const asked = latest.current;
    if (isFirstPublish) void findColleagues();
    const running = await lookup.find();
    if (running) await once(() => followOne(running, asked));
  };

  /** Publishes what the author confirmed. Every button goes through here: a draft they were not asked about is asked first. */
  const publish = (checked = lastYes.current) => {
    if (!isConfirmed(view, latest.current, isUnsaved)) return void open();
    lastYes.current = checked;
    lookup.forget();
    void once(async () => {
      begin();
      try {
        if (await save())
          return await run(
            latest.current,
            acceptedFor(latest.current, checked),
            // A save can find that a colleague has published the form.
            isFirstFor(latest.current),
          );
        dismiss();
      } finally {
        end();
      }
    });
  };

  /** Publishes the same saved draft again, with the warnings the author accepted. */
  const publishAnyway = async (
    draft: FormDraft,
    accepted: PublicationFinding[],
  ) => {
    if (view.isFollowed) return open();
    lastYes.current = { draft, findings: accepted };
    await once(async () => {
      begin();
      hold();
      try {
        await run(draft, accepted);
      } finally {
        end();
      }
    });
  };

  const { forget } = lookup;
  const close = useCallback(() => {
    forget();
    show(false);
  }, [forget, show]);

  return {
    isOpen,
    isShown,
    access,
    view,
    isFirstPublish,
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
