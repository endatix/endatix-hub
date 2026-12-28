"use client";

import { useCallback, useEffect, useState } from "react";
import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { PublicationFinding } from "@/lib/endatix-api/forms/publication-types";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { checkDraft } from "./check-run";
import { findingsToReview } from "./publish-view";

export type DraftCheck =
  /** Nothing is known: the publish itself runs the same checks. */
  { step: "unknown" } | { step: "checked"; findings: PublicationFinding[] };

const UNKNOWN: DraftCheck = { step: "unknown" };

/** What the check of one draft said, at which try. */
type Result = { draft: string; tries: number; check: DraftCheck };

async function resultOf(
  request: Parameters<typeof checkDraft>[0],
): Promise<DraftCheck> {
  const run = await checkDraft(request);
  if (!run) return UNKNOWN;
  const findings = findingsToReview(run);
  return run.status === "refused" && findings.length === 0
    ? UNKNOWN
    : { step: "checked", findings };
}

/**
 * Checks the saved draft while the author decides. `isOff`: what they would publish is not saved yet. It gives
 * `checkAgain` once a check of this draft has ended, and keeps it from then on.
 */
export function useDraftCheck(
  owner: DesignerOwner,
  { version, baselineToken }: DraftObservation,
  isOff: boolean,
) {
  const [tries, setTries] = useState(0);
  const [result, setResult] = useState<Result>();
  const draft = JSON.stringify([owner.formId, version, baselineToken]);
  useEffect(() => {
    if (isOff) return;
    const checking = new AbortController();
    const { signal } = checking;
    const request = { owner, draft: { version, baselineToken }, signal };
    const refresh = tries > 0 || undefined;
    void resultOf({ ...request, refresh }).then((check) => {
      if (!signal.aborted) setResult({ draft, tries, check });
    });
    return () => checking.abort();
  }, [owner, version, baselineToken, draft, tries, isOff]);

  const checkAgain = useCallback(() => setTries((count) => count + 1), []);
  if (isOff) return { check: UNKNOWN, isChecking: false };
  // Until a new answer, the last one about this draft stays in view.
  const isKnown = result?.draft === draft;
  const isChecking = !isKnown || result.tries !== tries;
  return isKnown
    ? { check: result.check, isChecking, checkAgain }
    : { check: UNKNOWN, isChecking };
}
