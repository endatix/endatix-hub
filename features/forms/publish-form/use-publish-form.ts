"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type RefObject,
} from "react";
import { toast } from "@/components/ui/toast";
import { sameObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type {
  FormPublication,
  PublicationFinding,
} from "@/lib/endatix-api/forms/publication-types";
import { useUnmountSignal } from "./use-unmount-signal";
import { publishDraft, type PublishOutcome } from "./publish-draft";

export type PublishView =
  | { step: "confirm" }
  | { step: "publishing" }
  | { step: "review"; draft: FormDraft; findings: PublicationFinding[] }
  | { step: "live"; run: FormPublication }
  /** Another publication ended; it held a different saved draft than `draft`. */
  | { step: "overtaken"; run: FormPublication; draft: FormDraft }
  /** `unconfirmed` may be live or still running. `draft` is the one it tried to publish. */
  | {
      step: "unconfirmed" | "failed";
      message: string;
      draft?: FormDraft;
      /** This page is older than the Hub: trying again needs a reload. */
      isHubUpdated?: boolean;
    };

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

const FAILED = "Publishing did not finish. Try again.";
const EARLIER_MAY_FINISH = "Your earlier publish may still finish.";
const LEFT_BEFORE_START =
  "You left before publishing started, so the form may not be live. Open it again to check.";
const SAVED_SINCE =
  "You saved newer changes after this publish started. Publish again to check them.";

export const liveName = ({ definitionNumber }: FormPublication) =>
  definitionNumber ? `v${definitionNumber}` : "The draft";

function endedView(run: FormPublication, draft: FormDraft): PublishView {
  const { draftVersion: version, baselineToken } = run;
  if (!sameObservation({ version, baselineToken }, draft))
    return { step: "overtaken", run, draft };
  if (run.committedAt || run.outcome === "unchanged")
    return { step: "live", run };
  const findings = run.findings?.findings.filter(
    ({ blocking, requiresAck }) => blocking || requiresAck,
  );
  if (run.status === "refused" && findings?.length)
    return { step: "review", draft, findings };
  return { step: "failed", message: run.failureReason ?? FAILED, draft };
}

function viewAfter(
  outcome: Exclude<PublishOutcome, { kind: "stale" }>,
  draft: FormDraft,
): PublishView {
  if (outcome.kind === "ended") return endedView(outcome.run, draft);
  const { kind: step, ...reason } = outcome;
  return { step, ...reason, draft };
}

const proofsOf = (accepted: PublicationFinding[]) =>
  accepted.map(({ key, reviewToken }) => ({
    key,
    reviewToken: reviewToken ?? "",
  }));

/** Whether the author said yes to the draft as it is now: in the confirmation, or by trying to publish this very one. */
function isConfirmed(view: PublishView, saved: FormDraft, isUnsaved: boolean) {
  if (view.step === "confirm") return true;
  const tried = "draft" in view ? view.draft : undefined;
  return !isUnsaved && !!tried && sameObservation(tried, saved);
}

/** It asks about the draft as it was, which a conflict ends. */
function asksAboutSavedDraft(view: PublishView) {
  if (view.step === "publishing" || view.step === "live") return false;
  return view.step === "review" || !("draft" in view);
}

/** The dialog's step and whether it is open; `isShown` tells a publish that ends later. */
function usePublishDialog(isShown: RefObject<boolean>, isPaused: boolean) {
  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState<PublishView>({ step: "confirm" });
  const show = useCallback(
    (shown: boolean) => {
      isShown.current = shown;
      setIsOpen(shown);
    },
    [isShown],
  );
  const open = useCallback(() => {
    setView((shown) =>
      shown.step === "publishing" ? shown : { step: "confirm" },
    );
    show(true);
  }, [show]);
  /** Closes it, ready to confirm again. */
  const dismiss = useCallback(() => {
    show(false);
    setView({ step: "confirm" });
  }, [show]);
  const stopAsking = useEffectEvent(() => {
    if (asksAboutSavedDraft(view)) dismiss();
  });
  useEffect(() => {
    if (isPaused) stopAsking();
  }, [isPaused]);
  return { isOpen, view, setView, show, open, dismiss };
}

/** Runs one publish at a time: a second click before the dialog changes does nothing. */
function useOnePublish(setView: (view: PublishView) => void) {
  const isRunning = useRef(false);
  return useCallback(
    async (work: () => Promise<void>) => {
      if (isRunning.current) return;
      isRunning.current = true;
      setView({ step: "publishing" });
      try {
        await work();
      } catch {
        setView({ step: "failed", message: FAILED });
      } finally {
        isRunning.current = false;
      }
    },
    [setView],
  );
}

/** Known from the author's yes until the server answered the start. */
function useStart({ release }: Pick<PublishFormOptions, "release">) {
  const [isStarting, setIsStarting] = useState(false);
  const running = useRef<{ answered: Promise<void>; end: () => void }>(
    undefined,
  );
  const begin = useCallback(() => {
    let end = () => {};
    const answered = new Promise<void>((resolve) => (end = resolve));
    running.current = { answered, end };
    setIsStarting(true);
  }, []);
  const end = useCallback(() => {
    running.current?.end();
    running.current = undefined;
    setIsStarting(false);
    release();
  }, [release]);
  /** Also before React renders it. */
  const isUnanswered = useCallback(() => running.current !== undefined, []);
  useEffect(
    () => () => {
      // Nothing sends the start again once the designer is gone.
      if (isUnanswered()) toast.error(LEFT_BEFORE_START);
    },
    [isUnanswered],
  );
  const whenAnswered = useCallback(async () => running.current?.answered, []);
  return { isStarting, begin, end, isUnanswered, whenAnswered };
}

/** Publishes the draft this designer saved and reports how it ended, also after the dialog was closed. */
export function usePublishForm({
  formId,
  latest,
  save,
  hold,
  release,
  isShown,
  isUnsaved,
  isPaused,
  onStale,
  onEnded,
  onHubUpdated,
}: PublishFormOptions) {
  const { isOpen, view, setView, show, open, dismiss } = usePublishDialog(
    isShown,
    isPaused,
  );
  const once = useOnePublish(setView);
  const { begin, end, ...starting } = useStart({ release });
  const signal = useUnmountSignal();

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

  const run = useCallback(
    async (draft: FormDraft, accepted: PublicationFinding[]) => {
      const outcome = await publishDraft({
        formId,
        draft,
        proofs: proofsOf(accepted),
        signal: signal(),
        onStarted: end,
      });
      if (signal().aborted) return;
      if (outcome.kind === "stale")
        return reportStale(outcome.head, draft, !!outcome.mayFinish);
      const next = viewAfter(outcome, draft);
      if (outcome.kind === "ended")
        await onEnded(next.step === "live" ? draft : undefined);
      else if (outcome.isHubUpdated) onHubUpdated();
      report(next);
    },
    [formId, signal, end, reportStale, report, onEnded, onHubUpdated],
  );

  /** Publishes what the author confirmed. Every button goes through here: a draft they were not asked about is asked first. */
  const publish = () => {
    if (!isConfirmed(view, latest.current, isUnsaved)) return open();
    void once(async () => {
      begin();
      try {
        if (await save()) return await run(latest.current, []);
        dismiss();
      } finally {
        end();
      }
    });
  };

  /** Publishes the same saved draft again, with the warnings the author accepted. */
  const publishAnyway = useCallback(
    (draft: FormDraft, accepted: PublicationFinding[]) =>
      once(async () => {
        begin();
        hold();
        try {
          await run(draft, accepted);
        } finally {
          end();
        }
      }),
    [once, begin, hold, end, run],
  );

  const close = useCallback(() => show(false), [show]);

  return { isOpen, view, open, close, publish, publishAnyway, ...starting };
}

export type PublishForm = ReturnType<typeof usePublishForm>;
