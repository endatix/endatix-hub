import { useCallback, useRef } from "react";
import { sameObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type { PublishOutcome } from "./publish-draft";

const mayStillRun = (outcome: PublishOutcome) =>
  outcome.kind === "unconfirmed" ||
  (outcome.kind === "stale" && !!outcome.mayFinish);

/**
 * Tells this page's publications from others. The API does not say who started one, so the page
 * remembers the draft of a start whose end it never learned.
 */
export function useOwnPublish() {
  const unfinished = useRef<FormDraft>(undefined);
  /** Whether a running publication of `draft` may be one that this page started. */
  const mayBeOwn = useCallback(
    (draft: FormDraft) =>
      !!unfinished.current && sameObservation(unfinished.current, draft),
    [],
  );
  const track = useCallback(
    async (draft: FormDraft, publish: () => Promise<PublishOutcome>) => {
      const earlier = unfinished.current;
      // Also when `publish` throws: it may have started one.
      unfinished.current = draft;
      const outcome = await publish();
      if (outcome.isOthers || !mayStillRun(outcome))
        unfinished.current = earlier;
      return { outcome, isOwn: !outcome.isOthers || mayBeOwn(draft) };
    },
    [mayBeOwn],
  );
  return { mayBeOwn, track };
}
