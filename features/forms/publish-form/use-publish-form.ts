"use client";

import { useCallback, useRef, useState, type RefObject } from "react";
import { toast } from "@/components/ui/toast";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type {
  FormPublication,
  PublicationFinding,
} from "@/lib/endatix-api/forms/publication-types";
import { useUnmountSignal } from "./use-unmount-signal";
import { publishDraft } from "./publish-draft";

export type PublishView =
  | { step: "confirm" }
  | { step: "publishing" }
  | { step: "review"; draft: FormDraft; findings: PublicationFinding[] }
  | { step: "live"; run: FormPublication }
  /** Another publication ended; it held a different saved draft. */
  | { step: "overtaken"; run: FormPublication }
  /** It may be live or still running. */
  | { step: "unconfirmed"; message: string }
  | { step: "failed"; message: string };

type PublishFormOptions = {
  formId: string;
  /** The draft as last saved from this canvas. */
  latest: RefObject<FormDraft>;
  /** Saves unsaved edits; `false` when they were not saved. */
  save: () => Promise<boolean>;
  onStale: (head: FormDraft) => void;
  /** `isLive`: the draft this designer last saved is what respondents get now. */
  onEnded: (isLive: boolean) => Promise<void>;
};

const FAILED = "Publishing did not finish. Try again.";
const SAVED_SINCE =
  "You saved newer changes after this publish started. Publish again to check them.";

export const liveName = ({ definitionNumber }: FormPublication) =>
  definitionNumber ? `v${definitionNumber}` : "The draft";

function endedView(run: FormPublication, draft: FormDraft): PublishView {
  if (run.draftVersion !== draft.version) return { step: "overtaken", run };
  if (run.committedAt || run.outcome === "unchanged")
    return { step: "live", run };
  const findings = run.findings?.findings.filter(
    ({ blocking, requiresAck }) => blocking || requiresAck,
  );
  if (run.status === "refused" && findings?.length)
    return { step: "review", draft, findings };
  return { step: "failed", message: run.failureReason ?? FAILED };
}

/** Publishes the draft this designer saved and reports how it ended, also after the dialog was closed. */
export function usePublishForm({
  formId,
  latest,
  save,
  onStale,
  onEnded,
}: PublishFormOptions) {
  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState<PublishView>({ step: "confirm" });
  const isShown = useRef(false);
  const show = useCallback((shown: boolean) => {
    isShown.current = shown;
    setIsOpen(shown);
  }, []);
  const signal = useUnmountSignal();
  const isRunning = useRef(false);

  const run = useCallback(
    async (draft: FormDraft, accepted: PublicationFinding[]) => {
      const proofs = accepted.map(({ key, reviewToken }) => ({
        key,
        reviewToken: reviewToken ?? "",
      }));
      const outcome = await publishDraft({
        formId,
        draft,
        proofs,
        signal: signal(),
      });
      if (signal().aborted) return;
      if (
        outcome.kind === "stale" &&
        outcome.head.version === latest.current.version
      ) {
        setView({ step: "failed", message: SAVED_SINCE });
        show(true);
        return;
      }
      if (outcome.kind === "stale") {
        show(false);
        setView({ step: "confirm" });
        onStale(outcome.head);
        return;
      }
      const next: PublishView =
        outcome.kind === "ended"
          ? endedView(outcome.run, draft)
          : { step: outcome.kind, message: outcome.message };
      if (outcome.kind === "ended")
        await onEnded(
          next.step === "live" && draft.version === latest.current.version,
        );
      setView(next);
      // Success does not interrupt an author who went back to editing.
      if (next.step === "live" && !isShown.current)
        toast.success(`${liveName(next.run)} is live`);
      else show(true);
    },
    [formId, signal, latest, show, onStale, onEnded],
  );

  /** Runs one publish at a time: a second click before the dialog changes does nothing. */
  const once = useCallback(async (work: () => Promise<void>) => {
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
  }, []);

  const publish = useCallback(
    () =>
      once(async () => {
        if (await save()) return run(latest.current, []);
        show(false);
        setView({ step: "confirm" });
      }),
    [once, save, run, latest, show],
  );

  /** Publishes the same saved draft again, with the warnings the author accepted. */
  const publishAnyway = useCallback(
    (draft: FormDraft, accepted: PublicationFinding[]) =>
      once(() => run(draft, accepted)),
    [once, run],
  );

  const open = useCallback(() => {
    setView((shown) =>
      shown.step === "publishing" ? shown : { step: "confirm" },
    );
    show(true);
  }, [show]);
  const close = useCallback(() => show(false), [show]);

  return { isOpen, view, open, close, publish, publishAnyway };
}

export type PublishForm = ReturnType<typeof usePublishForm>;
