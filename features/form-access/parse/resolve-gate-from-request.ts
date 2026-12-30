import type { FormStorageGateInput } from "../types";
import { readResponseToken, tokenTypeOf } from "./read-response-token";

export interface ResolveStorageGateInputOptions {
  /**
   * When false, do not attach the FPSK submission cookie (e.g. Hub session edit of a
   * specific submission where a stale respondent cookie would mismatch submissionId).
   */
  allowCookieFallback?: boolean;
}

/** Merges body gate fields with the httpOnly submission token cookie when no token was sent. */
export async function resolveStorageGateInput(
  gate: FormStorageGateInput,
  options: ResolveStorageGateInputOptions = {},
): Promise<FormStorageGateInput> {
  if (gate.token) {
    return normalizeGateTokenType(gate);
  }

  if (options.allowCookieFallback === false) {
    return gate;
  }

  const stored = await readResponseToken(gate.formId, gate.submissionId);
  return stored
    ? { ...gate, token: stored.token, tokenType: gate.tokenType ?? stored.tokenType }
    : gate;
}

function normalizeGateTokenType(
  gate: FormStorageGateInput,
): FormStorageGateInput {
  if (!gate.token || gate.tokenType) {
    return gate;
  }

  return {
    ...gate,
    tokenType: tokenTypeOf(gate.token),
  };
}
