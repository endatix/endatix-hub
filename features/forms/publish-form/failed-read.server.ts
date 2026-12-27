import "server-only";

import {
  ApiErrorType,
  type ApiError,
} from "@/lib/endatix-api/shared/api-result";
import { toResult } from "@/lib/result";

/**
 * Logs a failed API call, unless it is one to expect, and returns it for the route's answer. An API reply that
 * can't be read is a 502: the browser's own request was fine, and the reply's status can even be 200.
 */
export function failedRead(failed: ApiError, logMessage: string): ApiError {
  toResult(failed, { logMessage, loggerName: "forms.publish" });
  const { error } = failed;
  if (error.type !== ApiErrorType.JsonParseError) return failed;
  const details = { ...error.details, statusCode: 502 };
  return { ...failed, error: { ...error, details } };
}
