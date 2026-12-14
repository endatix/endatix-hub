import type { Session } from "next-auth";
import { Result } from "@/lib/result";
import { optionalPartialCookie, type FormStorageGateInput } from "../types";
import { formAccessForbidden } from "../http/form-access-result";
import { resolvePublicStorageGate } from "../parse/resolve-public-storage-gate";

/**
 * Same cookie rule as the normal read path (signed-in viewers use form policy, not the cookie).
 * A personal link selects its submission snapshot; an anonymous resume cookie is optional.
 */
export async function resolveAuthoredImageGate(
  gate: FormStorageGateInput,
  session: Session | null,
) {
  const { tokenType, ...credentialInput } = gate;
  const result = await resolvePublicStorageGate(credentialInput, session);
  if (Result.isError(result)) return result;
  if (gate.token && tokenType && tokenType !== result.value.tokenType) {
    return formAccessForbidden<FormStorageGateInput>("Form access denied");
  }
  if (gate.token || gate.submissionId) return result;
  if (result.value.tokenType !== "SubmissionToken") return result;
  return Result.success({
    ...result.value,
    [optionalPartialCookie]: true as const,
  });
}
