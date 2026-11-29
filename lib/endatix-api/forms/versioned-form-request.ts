import { Result } from "@/lib/result";
import { isFormVersion, validateEndatixId } from "@/lib/utils/type-validators";
import { ApiResult } from "../shared/api-result";
import { hasBaseline, type DraftObservation } from "./draft-observation";

export function ifMatch(version: string) {
  return { headers: { "If-Match": `"${version}"` } };
}

export function versionedFormRequest(formId: string, observed: string | DraftObservation) {
  const proof = typeof observed === "string" ? {version:observed} : observed;
  const {version} = proof;
  const id = validateEndatixId(formId, "formId");
  if (Result.isError(id)) return ApiResult.validationError<never>(id.message);
  if (!isFormVersion(version) || /^0\d/.test(version)) {
    return ApiResult.validationError<never>("Invalid draft version.");
  }
  if (!hasBaseline(proof)) return ApiResult.validationError<never>("Missing or invalid projected draft baseline. Reopen the designer.");
  const headers: Record<string,string> = ifMatch(version).headers;
  if (version === "0") headers["If-Draft-Baseline"] = proof.baselineToken!;
  return ApiResult.success({
    path: `/forms/${id.value}`,
    options: {headers},
  });
}
