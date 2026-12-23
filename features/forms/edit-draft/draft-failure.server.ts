import "server-only";

import {
  ApiErrorType,
  isAuthError,
  isValidationError,
  type ApiError,
} from "@/lib/endatix-api/shared/api-result";
import { Result, toResult } from "@/lib/result";
import type { WriteResult } from "@/lib/survey-features/draft-autosave/controller";

type Failed = Exclude<WriteResult, { kind: "saved" | "stale" }>;

/** Trying the same write again can succeed; it may even have reached the draft. */
const PASSING = new Set([
  ApiErrorType.NetworkError,
  ApiErrorType.ServerError,
  ApiErrorType.RateLimitError,
  // The API took the write, but its answer could not be read.
  ApiErrorType.JsonParseError,
]);

function failureKind(reply: ApiError) {
  if (isAuthError(reply)) return "auth";
  if (PASSING.has(reply.error.type)) return "offline";
  // Only the API's own 400 is about the survey; the author must change it before a retry.
  const isRefusedSurvey =
    isValidationError(reply) && reply.error.details?.statusCode === 400;
  return isRefusedSurvey ? "rejected" : "error";
}

/** Why the draft was not saved or discarded, for the designer. */
export function draftFailure(
  reply: ApiError,
  verb: "save" | "discard",
): Failed {
  const failed = toResult(reply, {
    fallbackMessage: `Could not ${verb} the draft. Try again.`,
    logMessage: `Draft ${verb} failed.`,
    loggerName: "forms.draft",
  });
  return {
    kind: failureKind(reply),
    message: Result.isError(failed) ? failed.message : "Try again.",
  };
}
