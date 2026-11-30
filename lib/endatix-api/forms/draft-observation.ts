export interface DraftObservation {
  version: string;
  baselineToken?: string | null;
}

export function hasBaseline(proof: DraftObservation) {
  return proof.version !== "0" || (typeof proof.baselineToken === "string" && /^[a-f0-9]{64}$/.test(proof.baselineToken));
}

export function sameObservation(a: DraftObservation, b: DraftObservation) {
  return a.version === b.version && (a.version !== "0" || (hasBaseline(a) && a.baselineToken === b.baselineToken));
}
