/** The draft a write was based on: its Version and, at version zero, the read's `baselineToken`. */
export interface DraftObservation {
  version: string;
  baselineToken?: string | null;
}

const DRAFT_TOKEN = /^[a-f0-9]{64}$/;

/** A baseline or live target token as the API issues it: 64 lowercase hex digits. */
export function isDraftToken(token: unknown): token is string {
  return typeof token === "string" && DRAFT_TOKEN.test(token);
}

/** A persisted head needs only its Version; version zero also needs the read's baseline. */
export function hasBaseline(observed: DraftObservation): boolean {
  return observed.version !== "0" || isDraftToken(observed.baselineToken);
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
