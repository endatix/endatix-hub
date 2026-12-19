import { Result } from "@/lib/result";
import { isFormVersion, validateEndatixId } from "@/lib/utils/type-validators";
import { ApiResult } from "../shared/api-result";
import { ifMatch } from "../shared/precondition";
import { hasBaseline, type DraftObservation } from "./draft-observation";

export type VersionedFormRequest = {
  path: string;
  options: { headers: Record<string, string> };
};

// `If-Match` with the Version read, and at version zero `If-Draft-Baseline` with the read's baseline.
function draftPrecondition(
  observed: DraftObservation,
): ApiResult<Record<string, string>> {
  if (!isFormVersion(observed.version)) {
    return ApiResult.validationError("Invalid draft version.");
  }
  if (!hasBaseline(observed)) {
    return ApiResult.validationError(
      "Missing or invalid draft baseline. Reopen the designer.",
    );
  }
  const match = ifMatch(observed.version);
  if (!match.success) return match;
  const headers: Record<string, string> = { ...match.data.headers };
  if (observed.version === "0") {
    headers["If-Draft-Baseline"] = observed.baselineToken!;
  }
  return ApiResult.success(headers);
}

/**
 * The path and precondition headers of a write to a form's draft.
 * A malformed form ID, version or baseline is refused before the call.
 */
export function versionedFormRequest(
  formId: string,
  observed: string | DraftObservation,
): ApiResult<VersionedFormRequest> {
  const id = validateEndatixId(formId, "formId");
  if (Result.isError(id)) return ApiResult.validationError(id.message);
  const headers = draftPrecondition(
    typeof observed === "string" ? { version: observed } : observed,
  );
  if (!headers.success) return headers;
  return ApiResult.success({
    path: `/forms/${id.value}`,
    options: { headers: headers.data },
  });
}
