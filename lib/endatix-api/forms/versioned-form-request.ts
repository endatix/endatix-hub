import { Result } from "@/lib/result";
import { isFormVersion, validateEndatixId } from "@/lib/utils/type-validators";
import { ApiResult } from "../shared/api-result";
import { ifMatch } from "../shared/precondition";
import { hasBaseline, type DraftObservation } from "./draft-observation";

export type VersionedFormRequest = {
  path: string;
  options: { headers: Record<string, string> };
};

// A strong ETag (`"7"`) names the same Version as its digits, so a 412's or a read's `eTag` can be sent back.
const unquoted = (version: string) => /^"(.*)"$/.exec(version)?.[1] ?? version;

// `If-Match` with the Version read, and at version zero `If-Draft-Baseline` with the read's baseline.
function draftPrecondition(
  observed: DraftObservation,
): ApiResult<Record<string, string>> {
  const version = unquoted(observed.version);
  if (!isFormVersion(version)) {
    return ApiResult.validationError("Invalid Version.");
  }
  if (!hasBaseline({ ...observed, version })) {
    return ApiResult.validationError(
      "Missing or invalid draft baseline. Reopen the designer.",
    );
  }
  const match = ifMatch(version);
  if (!match.success) return match;
  const headers: Record<string, string> = { ...match.data.headers };
  if (version === "0") {
    headers["If-Draft-Baseline"] = observed.baselineToken!;
  }
  return ApiResult.success(headers);
}

/**
 * The path and precondition headers of a request that names the draft it observed.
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
