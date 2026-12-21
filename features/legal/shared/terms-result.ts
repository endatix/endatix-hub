import { Result, type ResultType } from "@/lib/result";
import type { Error as ResultError } from "@/lib/result/result";

/** The 409 of a notice or an acceptance: the shown Terms version is no longer current. */
export const TERMS_STALE_CODE = "terms_stale";

export function isTermsVersionNumber(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0;
}

/** A 409 becomes `terms_stale`; any other failure carries `message`. */
export function staleOr<T>(error: ResultError, message: string): ResultType<T> {
  if (error.statusCode === 409)
    return Result.error(error.message, undefined, TERMS_STALE_CODE);
  return Result.error(message, undefined, error.errorCode, {
    statusCode: error.statusCode,
    traceId: error.traceId,
  });
}

export function isTermsStale<T>(result: ResultType<T>) {
  return Result.isError(result) && result.errorCode === TERMS_STALE_CODE;
}
