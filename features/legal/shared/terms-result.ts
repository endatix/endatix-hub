import { Result, type ResultType } from "@/lib/result";
import {
  ErrorType,
  type Error as ResultError,
  type ErrorSupport,
} from "@/lib/result/result";

/** The 409 of a notice or an acceptance: the shown Terms version is no longer current. */
export const TERMS_STALE_CODE = "terms_stale";

export function isTermsVersionNumber(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0;
}

/**
 * A 409 becomes `terms_stale`. A validation error keeps the API's explanation;
 * any other failure carries `message`. Both keep the support fields.
 */
export function staleOr<T>(error: ResultError, message: string): ResultType<T> {
  const support = supportOf(error);
  if (error.statusCode === 409)
    return Result.error(
      error.message,
      error.details,
      TERMS_STALE_CODE,
      support,
    );
  if (error.errorType === ErrorType.ValidationError)
    return Result.validationError(
      error.message,
      error.details,
      error.errorCode,
      support,
    );
  return Result.error(message, error.details, error.errorCode, support);
}

function supportOf(error: ResultError): ErrorSupport {
  const { statusCode, traceId, problemTitle, problemMediaType, existingId } =
    error;
  return { statusCode, traceId, problemTitle, problemMediaType, existingId };
}

export function isTermsStale<T>(result: ResultType<T>) {
  return Result.isError(result) && result.errorCode === TERMS_STALE_CODE;
}
