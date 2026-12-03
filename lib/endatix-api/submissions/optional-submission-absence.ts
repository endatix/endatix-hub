import {
  isNotFoundError,
  isValidationError,
  type ApiResult,
} from "../shared/api-result";

/**
 * Why an optional submission lookup found nothing: `missing` when the API reports it absent,
 * `invalid` when it rejects the request, otherwise undefined. Callers decide which outcome they accept.
 */
export function optionalSubmissionAbsence(
  result: ApiResult<unknown>,
): "missing" | "invalid" | undefined {
  if (isNotFoundError(result)) return "missing";
  if (isValidationError(result)) return "invalid";
  return undefined;
}
