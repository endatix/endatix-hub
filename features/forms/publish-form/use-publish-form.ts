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
  /** Another publication ended; it held a different saved draft. */
  | { step: "overtaken"; run: FormPublication }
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
  /** Whether the dialog is open, also before React renders it. */
  isShown: RefObject<boolean>;
  /** The author must first choose a draft, so the one the dialog asks about may not be it. */
  isPaused: boolean;
  onStale: (head: FormDraft) => void;
  /** `published` is the draft respondents get now; `undefined` when this publish made none live. */
  onEnded: (published: FormDraft | undefined) => Promise<void>;
  onHubUpdated: () => void;
};

const FAILED = "Publishing did not finish. Try again.";
const SAVED_SINCE =
  "You saved newer changes after this publish started. Publish again to check them.";

export const liveName = ({ definitionNumber }: FormPublication) =>
  definitionNumber ? `v${definitionNumber}` : "The draft";

function endedView(run: FormPublication, draft: FormDraft): PublishView {
  const { draftVersion: version, baselineToken } = run;
  if (!sameObservation({ version, baselineToken }, draft))
    return { step: "overtaken", run };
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

/** Its button publishes the saved draft without asking about it again. */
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

/** Publishes the draft this designer saved and reports how it ended, also after the dialog was closed. */
export function usePublishForm({
  formId,
  latest,
  save,
  hold,
  release,
  isShown,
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
    (moved: FormDraft, draft: FormDraft) => {
      if (sameObservation(moved, latest.current))
        return report({ step: "failed", message: SAVED_SINCE, draft });
      dismiss();
      onStale(moved);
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
        onStarted: release,
      });
      if (signal().aborted) return;
      if (outcome.kind === "stale") return reportStale(outcome.head, draft);
      const next = viewAfter(outcome, draft);
      if (outcome.kind === "ended")
        await onEnded(next.step === "live" ? draft : undefined);
      else if (outcome.isHubUpdated) onHubUpdated();
      report(next);
    },
    [formId, signal, release, reportStale, report, onEnded, onHubUpdated],
  );

  const publish = useCallback(
    () =>
      once(async () => {
        try {
          if (await save()) return await run(latest.current, []);
          dismiss();
        } finally {
          release();
        }
      }),
    [once, save, release, run, latest, dismiss],
  );

  /** Publishes the same saved draft again, with the warnings the author accepted. */
  const publishAnyway = useCallback(
    (draft: FormDraft, accepted: PublicationFinding[]) =>
      once(async () => {
        hold();
        try {
          await run(draft, accepted);
        } finally {
          release();
        }
      }),
    [once, hold, release, run],
  );

  const close = useCallback(() => show(false), [show]);

  return { isOpen, view, open, close, publish, publishAnyway };
}

export type PublishForm = ReturnType<typeof usePublishForm>;
