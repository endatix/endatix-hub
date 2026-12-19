import { Result } from "@/lib/result";
import { isFormVersion, validateEndatixId } from "@/lib/utils/type-validators";
import { ApiResult } from "../shared/api-result";
import { ifMatch } from "../shared/precondition";
import { hasBaseline, type DraftObservation } from "./draft-observation";

export type VersionedFormRequest = {
  path: string;
  options: { headers: Record<string, string> };
};

/**
 * The path and precondition headers of a write to a form's draft: `If-Match` with the Version read,
 * and at version zero `If-Draft-Baseline` with the read's baseline. Refused before the call otherwise.
 */
export function versionedFormRequest(
  formId: string,
  observed: string | DraftObservation,
): ApiResult<VersionedFormRequest> {
  const id = validateEndatixId(formId, "formId");
  if (Result.isError(id)) return ApiResult.validationError(id.message);
  const proof = typeof observed === "string" ? { version: observed } : observed;
  if (!isFormVersion(proof.version)) {
    return ApiResult.validationError("Invalid draft version.");
  }
  if (!hasBaseline(proof)) {
    return ApiResult.validationError(
      "Missing or invalid draft baseline. Reopen the designer.",
    );
  }
  const match = ifMatch(proof.version);
  if (!match.success) return match;
  const headers: Record<string, string> = { ...match.data.headers };
  if (proof.version === "0")
    headers["If-Draft-Baseline"] = proof.baselineToken!;
  return ApiResult.success({
    path: `/forms/${id.value}`,
    options: { headers },
  });
}
