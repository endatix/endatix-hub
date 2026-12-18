import { ApiErrorDetails, ApiResult } from "./api-result";
import { getErrorMessageWithFallback } from "./error-codes";
import { parseErrorResponse, type ProblemDetails } from "./problem-details";
import { isDecimalDigitString } from "@/lib/utils/type-validators";

/**
 * Maps a non-OK fetch Response to an ApiResult error using shared problem-details parsing
 * and consistent status -> ApiErrorType mapping. Used by both the Node-side EndatixApi and
 * browser-side public clients to keep error semantics in lock-step.
 */
export async function mapResponseToApiError<T>(
  response: Response,
  details: ApiErrorDetails,
): Promise<ApiResult<T>> {
  const problemDetails = await parseErrorResponse(response).catch(() => null);

  const serverErrorCode = problemDetails?.errorCode;

  const problemMessage =
    (problemDetails?.detail ?? problemDetails?.title)?.trim() || undefined;
  // Prefer the server's problem detail over a canned error-code message.
  // When the body has no readable detail/title and no errorCode, leave message
  // undefined so status-specific factories (e.g. conflictError) apply their own fallback.
  let message: string | undefined;
  if (problemDetails) {
    message = problemMessage;
    if (!message && serverErrorCode) {
      message = getErrorMessageWithFallback(serverErrorCode);
    }
  }

  const enrichedDetails = enrichDetails(details, response, problemDetails);

  const retryAfter = response.headers.get("Retry-After");
  const retryAfterSeconds = parseRetryAfter(retryAfter);
  const detailsWithRetryAfter =
    response.status === 429 && retryAfterSeconds !== undefined
      ? {
          ...enrichedDetails,
          retryAfter: retryAfterSeconds,
        }
      : enrichedDetails;

  return ApiResult.httpStatusError(
    response.status,
    message,
    serverErrorCode,
    detailsWithRetryAfter,
    problemDetails?.fields,
  );
}

/** The request's details, completed from the response and its problem details. */
function enrichDetails(
  details: ApiErrorDetails,
  response: Response,
  problemDetails: ProblemDetails | null,
): ApiErrorDetails {
  const problemMediaType = mediaTypeOf(response);
  return {
    ...details,
    ...preconditionDetails(response, problemDetails),
    statusCode: details.statusCode ?? response.status,
    details: problemDetails?.detail ?? details.details,
    traceId: problemDetails?.traceId ?? details.traceId,
    problemTitle: problemDetails?.title ?? details.problemTitle,
    problemMediaType: problemMediaType || details.problemMediaType,
    existingId: problemDetails?.existingId ?? details.existingId,
    previousSchemaRetained:
      problemDetails?.previousSchemaRetained ?? details.previousSchemaRetained,
  };
}

/** What a 412 tells the caller to retry with: the current version, its ETag, the winning resource. */
function preconditionDetails(
  response: Response,
  problemDetails: ProblemDetails | null,
): ApiErrorDetails {
  if (response.status !== 412) return {};
  const version = problemDetails?.extensions?.version;
  return {
    version:
      typeof version === "string" && isDecimalDigitString(version)
        ? version
        : undefined,
    eTag: strongVersionTag(response.headers.get("ETag")),
    payload: problemDetails?.extensions,
  };
}

/** An Endatix ETag is its Version, strongly quoted (`"7"`); anything else cannot go back as If-Match. */
function strongVersionTag(eTag: string | null): string | undefined {
  return eTag && /^"\d+"$/.test(eTag) ? eTag : undefined;
}

function mediaTypeOf(response: Response): string | undefined {
  return response.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();
}

function parseRetryAfter(retryAfter: string | null): number | undefined {
  if (!retryAfter) {
    return undefined;
  }

  const delaySeconds = Number.parseInt(retryAfter, 10);
  if (Number.isFinite(delaySeconds)) {
    return Math.max(0, delaySeconds);
  }

  const retryDate = Date.parse(retryAfter);
  if (!Number.isFinite(retryDate)) {
    return undefined;
  }

  return Math.max(0, Math.floor((retryDate - Date.now()) / 1000));
}
