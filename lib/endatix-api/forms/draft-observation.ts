import { z } from "zod";

/** The draft a write was based on: its Version and, at version zero, the read's `baselineToken`. */
export interface DraftObservation {
  version: string;
  baselineToken?: string | null;
}

/** A baseline or live target token as the API issues it: 64 lowercase hex digits. */
export const draftTokenSchema = z.string().regex(/^[a-f0-9]{64}$/);

export function isDraftToken(token: unknown): token is string {
  return draftTokenSchema.safeParse(token).success;
}

/** A persisted head needs only its Version; version zero also needs the read's baseline. */
export function hasBaseline(observed: DraftObservation): boolean {
  return observed.version !== "0" || isDraftToken(observed.baselineToken);
}

/** Both name the same draft: one Version, and at version zero one baseline that the read issued. */
export function sameObservation(
  left: DraftObservation,
  right: DraftObservation,
): boolean {
  if (left.version !== right.version) return false;
  if (left.version !== "0") return true;
  return hasBaseline(left) && left.baselineToken === right.baselineToken;
}
