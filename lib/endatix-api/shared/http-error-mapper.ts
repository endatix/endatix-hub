import { ApiErrorDetails, ApiResult } from "./api-result";
import { getErrorMessageWithFallback } from "./error-codes";
import { parseErrorResponse, type ProblemDetails } from "./problem-details";
import { isDecimalDigitString } from "@/lib/utils/type-validators";

/** Rate limited (429) or briefly busy (503). */
const RETRY_AFTER_STATUSES: ReadonlySet<number> = new Set([429, 503]);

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

  return ApiResult.httpStatusError(
    response.status,
    messageOf(problemDetails),
    problemDetails?.errorCode,
    {
      ...enrichDetails(details, response, problemDetails),
      ...retryDetails(response),
    },
    problemDetails?.fields,
  );
}

/**
 * The server's problem detail, preferred over a canned error-code message.
 * With no readable detail, title or errorCode it is undefined, so status-specific
 * factories (e.g. conflictError) apply their own fallback.
 */
function messageOf(problemDetails: ProblemDetails | null): string | undefined {
  if (!problemDetails) return undefined;
  const message = (problemDetails.detail ?? problemDetails.title)?.trim();
  if (message) return message;
  const { errorCode } = problemDetails;
  return errorCode ? getErrorMessageWithFallback(errorCode) : undefined;
}

/** When to send the request again, on the statuses that say so. */
function retryDetails(response: Response): ApiErrorDetails {
  if (!RETRY_AFTER_STATUSES.has(response.status)) return {};
  const retryAfter = parseRetryAfter(response.headers.get("Retry-After"));
  return retryAfter === undefined ? {} : { retryAfter };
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
    peopleWithSeveral: peopleWithSeveral(problemDetails),
    previousSchemaRetained:
      problemDetails?.previousSchemaRetained ?? details.previousSchemaRetained,
  };
}

function peopleWithSeveral(
  problemDetails: ProblemDetails | null,
): number | undefined {
  if (problemDetails?.errorCode !== "repeat_responses") return undefined;
  const count = problemDetails.extensions?.peopleWithSeveral;
  return Number.isSafeInteger(count) ? Number(count) : undefined;
}

/** What a 412 tells the caller to retry with: the current version, its ETag, the winning resource. */
function preconditionDetails(
  response: Response,
  problemDetails: ProblemDetails | null,
): ApiErrorDetails {
  if (response.status !== 412) return {};
  const bodyVersion = decimalVersion(problemDetails?.extensions?.version);
  const tagVersion = strongTagVersion(response.headers.get("ETag"));
  const version = bodyVersion ?? tagVersion;
  return {
    version,
    // The body wins: an ETag naming another version would send the retry to the wrong one.
    eTag: tagVersion && tagVersion === version ? `"${tagVersion}"` : undefined,
    payload: problemDetails?.extensions,
  };
}

function decimalVersion(value: unknown): string | undefined {
  return typeof value === "string" && isDecimalDigitString(value)
    ? value
    : undefined;
}

/** An Endatix ETag is its Version, strongly quoted (`"7"`); anything else cannot go back as If-Match. */
function strongTagVersion(eTag: string | null): string | undefined {
  return /^"(\d+)"$/.exec(eTag ?? "")?.[1];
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
