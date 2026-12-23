"use client";

import { useCallback, useEffect, useState } from "react";
import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { PublicationFinding } from "@/lib/endatix-api/forms/publication-types";
import { checkDraft } from "./check-run";
import { findingsToReview } from "./publish-view";

export type DraftCheck =
  | { step: "checking" }
  /** Nothing is known: the publish itself runs the same checks. */
  | { step: "unknown" }
  | { step: "checked"; findings: PublicationFinding[] };

const CHECKING: DraftCheck = { step: "checking" };
const UNKNOWN: DraftCheck = { step: "unknown" };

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

/** Checks the saved draft while the author decides. `isOff`: what they would publish is not saved yet. */
export function useDraftCheck(
  formId: string,
  { version, baselineToken }: DraftObservation,
  isOff: boolean,
) {
  const [tries, setTries] = useState(0);
  const [result, setResult] = useState<{ of: string; check: DraftCheck }>();
  const of = JSON.stringify([formId, version, baselineToken, tries]);
  useEffect(() => {
    if (isOff) return;
    const checking = new AbortController();
    const { signal } = checking;
    const draft = { version, baselineToken };
    const refresh = tries > 0 || undefined;
    void resultOf({ formId, draft, refresh, signal }).then((check) => {
      if (!signal.aborted) setResult({ of, check });
    });
    return () => checking.abort();
  }, [formId, version, baselineToken, tries, of, isOff]);

  const checkAgain = useCallback(() => setTries((count) => count + 1), []);
  const known = result?.of === of ? result.check : CHECKING;
  return { check: isOff ? UNKNOWN : known, checkAgain };
}
