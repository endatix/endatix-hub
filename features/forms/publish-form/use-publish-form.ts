"use client";

import { useCallback, useState, type RefObject } from "react";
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
  | { step: "failed"; message: string };

type PublishFormOptions = {
  formId: string;
  /** The draft as last saved from this canvas. */
  latest: RefObject<FormDraft>;
  /** Saves unsaved edits; `false` when they were not saved. */
  save: () => Promise<boolean>;
  onStale: (head: FormDraft) => void;
  onEnded: () => Promise<void>;
};

const FAILED = "Publishing did not finish. Try again.";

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
  const signal = useUnmountSignal();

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
      if (outcome.kind === "stale") {
        setIsOpen(false);
        setView({ step: "confirm" });
        onStale(outcome.head);
        return;
      }
      if (outcome.kind === "ended") await onEnded();
      const next =
        outcome.kind === "ended"
          ? endedView(outcome.run, draft)
          : ({ step: "failed", message: outcome.message } as const);
      setView(next);
      setIsOpen(true);
    },
    [formId, signal, onStale, onEnded],
  );

  const publish = useCallback(async () => {
    setView({ step: "publishing" });
    try {
      if (await save()) return await run(latest.current, []);
      setIsOpen(false);
      setView({ step: "confirm" });
    } catch {
      setView({ step: "failed", message: FAILED });
      toast.error(FAILED);
    }
  }, [save, run, latest]);

  /** Publishes the same saved draft again, with the warnings the author accepted. */
  const publishAnyway = useCallback(
    async (draft: FormDraft, accepted: PublicationFinding[]) => {
      setView({ step: "publishing" });
      await run(draft, accepted);
    },
    [run],
  );

  const open = useCallback(() => {
    setView((shown) =>
      shown.step === "publishing" ? shown : { step: "confirm" },
    );
    setIsOpen(true);
  }, []);
  const close = useCallback(() => setIsOpen(false), []);

  return { isOpen, view, open, close, publish, publishAnyway };
}

export type PublishForm = ReturnType<typeof usePublishForm>;
