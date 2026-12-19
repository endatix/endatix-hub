/** The draft a write was based on: its Version and, at version zero, the read's `baselineToken`. */
export interface DraftObservation {
  version: string;
  baselineToken?: string | null;
}

const BASELINE_TOKEN = /^[a-f0-9]{64}$/;

/** A persisted head needs only its Version; version zero also needs the read's baseline. */
export function hasBaseline(observed: DraftObservation): boolean {
  return (
    observed.version !== "0" ||
    (typeof observed.baselineToken === "string" &&
      BASELINE_TOKEN.test(observed.baselineToken))
  );
}

/** Two reads saw the same draft: the same Version, and at version zero the same baseline. */
export function sameObservation(
  a: DraftObservation,
  b: DraftObservation,
): boolean {
  if (a.version !== b.version) return false;
  return (
    a.version !== "0" || (hasBaseline(a) && a.baselineToken === b.baselineToken)
  );
}
