import { NextResponse } from "next/server";
import {
  ApiError,
  ApiErrorType,
  ApiResult,
  getErrorMessageWithFallback,
} from "../endatix-api/types";
import { ProblemDetails } from "../endatix-api/shared/problem-details";

interface ErrorResponse {
  title?: string;
  detail?: string;
  errorCode?: string;
  traceId?: string;
  fields?: Record<string, string[]>;
}

const HTTP_ERROR_PRESENTATION: Record<number, { title: string; type: string }> =
  {
    400: {
      title: "Bad Request",
      type: "https://datatracker.ietf.org/doc/html/rfc7231#section-6.5.1",
    },
    401: {
      title: "Unauthorized",
      type: "https://datatracker.ietf.org/doc/html/rfc7235#section-3.1",
    },
    403: {
      title: "Forbidden",
      type: "https://datatracker.ietf.org/doc/html/rfc7231#section-6.5.3",
    },
    404: {
      title: "Not Found",
      type: "https://datatracker.ietf.org/doc/html/rfc7231#section-6.5.4",
    },
    409: {
      title: "Conflict",
      type: "https://datatracker.ietf.org/doc/html/rfc7231#section-6.5.8",
    },
    413: {
      title: "Content Too Large",
      type: "https://datatracker.ietf.org/doc/html/rfc9110#section-15.5.14",
    },
    429: {
      title: "Too Many Requests",
      type: "https://datatracker.ietf.org/doc/html/rfc6585#section-4",
    },
    500: {
      title: "Internal Server Error",
      type: "https://datatracker.ietf.org/doc/html/rfc7231#section-6.6.1",
    },
    502: {
      title: "Bad Gateway",
      type: "https://datatracker.ietf.org/doc/html/rfc7231#section-6.6.3",
    },
  };

const DEFAULT_INVALID_JSON_DETAIL = "Invalid JSON body";

export type ParsedJsonBody<T> =
  | { ok: true; value: T }
  | { ok: false; error: NextResponse };

/** The body as text; `undefined`, without reading the rest, once it is over the limit. */
async function readText(request: Request, maxBytes: number) {
  if (Number(request.headers.get("content-length")) > maxBytes)
    return undefined;
  let size = 0;
  let text = "";
  const decoder = new TextDecoder();
  // A request without a size, or with a false one, is counted as it arrives.
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > maxBytes) return undefined;
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

/**
 * Parses the JSON body of a request.
 * @param request - The request object.
 * @param options - The options object.
 * @returns The parsed JSON body.
 */
export async function parseJsonBody<T>(
  request: Request,
  options?: {
    invalidDetail?: string;
    /** Answers 413 with `detail` to a larger body, before parsing it. */
    limit?: { bytes: number; detail: string };
  },
): Promise<ParsedJsonBody<T>> {
  try {
    const limit = options?.limit;
    if (!limit) return { ok: true, value: (await request.json()) as T };
    const text = await readText(request, limit.bytes);
    if (text !== undefined) return { ok: true, value: JSON.parse(text) as T };
    const { detail } = limit;
    return { ok: false, error: apiResponses.contentTooLarge({ detail }) };
  } catch {
    return {
      ok: false,
      error: apiResponses.badRequest({
        detail: options?.invalidDetail ?? DEFAULT_INVALID_JSON_DETAIL,
      }),
    };
  }
}

/**
 * Parses JSON when present; returns defaultValue for an empty body.
 */
export async function parseOptionalJsonBody<T>(
  request: Request,
  defaultValue: T,
  options?: { invalidDetail?: string },
): Promise<ParsedJsonBody<T>> {
  try {
    const text = await request.text();
    if (text.length === 0) {
      return { ok: true, value: defaultValue };
    }

    return { ok: true, value: JSON.parse(text) as T };
  } catch {
    return {
      ok: false,
      error: apiResponses.badRequest({
        detail: options?.invalidDetail ?? DEFAULT_INVALID_JSON_DETAIL,
      }),
    };
  }
}

export function toApiResponse<T>(result: ApiResult<T>): NextResponse {
  if (ApiResult.isSuccess(result)) {
    return NextResponse.json(result.data);
  }

  return createProblemDetailsResponse(
    mapApiErrorToErrorResponse(result),
    getHttpStatusFromApiResult(result),
  );
}

function getHttpStatusFromApiResult<T>(result: ApiResult<T>): number {
  if (ApiResult.isSuccess(result)) {
    return 200;
  }

  return (
    result.error.details?.statusCode ??
    getHttpStatusFromApiErrorType(result.error.type)
  );
}

function getHttpStatusFromApiErrorType(errorType: ApiErrorType): number {
  switch (errorType) {
    case ApiErrorType.AuthError:
      return 401;
    case ApiErrorType.ForbiddenError:
      return 403;
    case ApiErrorType.NotFoundError:
      return 404;
    case ApiErrorType.ConflictError:
      return 409;
    case ApiErrorType.ValidationError:
    case ApiErrorType.JsonParseError:
      return 400;
    case ApiErrorType.RateLimitError:
      return 429;
    default:
      return 500;
  }
}

function mapApiErrorToErrorResponse(apiError: ApiError): ErrorResponse {
  // Prefer the concrete API message when present. Canned error-code text is a
  // fallback only — otherwise known codes like `unknown_error` wipe useful detail.
  const detail =
    apiError.error.message?.trim() ||
    getErrorMessageWithFallback(apiError.error.errorCode);

  return {
    detail,
    errorCode: apiError.error.errorCode,
    traceId: apiError.error.details?.traceId,
    fields: apiError.error.fields,
  };
}

function getHttpErrorPresentation(status: number): {
  title: string;
  type: string;
} {
  return (
    HTTP_ERROR_PRESENTATION[status] ?? {
      type: `https://httpstatuses.com/${status}`,
      title: `${status} Error`,
    }
  );
}

function createProblemDetailsResponse(
  error: ErrorResponse,
  status: number,
): NextResponse {
  const presentation = getHttpErrorPresentation(status);

  const problemDetails: ProblemDetails = {
    type: presentation.type,
    title: error.title || presentation.title,
    detail: error.detail || presentation.title,
    status,
  };

  if (error.errorCode) {
    problemDetails.errorCode = error.errorCode;
  }

  if (error.traceId) {
    problemDetails.traceId = error.traceId;
  }

  if (error.fields) {
    problemDetails.fields = error.fields;
  }

  return NextResponse.json(problemDetails, { status });
}

export const apiResponses = {
  unauthorized: (error: ErrorResponse) =>
    createProblemDetailsResponse(error, 401),
  forbidden: (error: ErrorResponse) => createProblemDetailsResponse(error, 403),
  badRequest: (error: ErrorResponse) =>
    createProblemDetailsResponse(error, 400),
  notFound: (error: ErrorResponse) => createProblemDetailsResponse(error, 404),
  contentTooLarge: (error: ErrorResponse) =>
    createProblemDetailsResponse(error, 413),
  badGateway: (error: ErrorResponse) =>
    createProblemDetailsResponse(error, 502),
  serverError: (error: ErrorResponse) =>
    createProblemDetailsResponse(error, 500),
};

export interface CachingOptions {
  storeMode?: "browserOnly" | "noStore";
  etag?: string;
}

export function setResponseCachingHeaders(
  response: NextResponse,
  options: CachingOptions,
): void {
  const { storeMode = "browserOnly" } = options;
  if (storeMode === "browserOnly") {
    response.headers.set(
      "Cache-Control",
      "private, max-age=0, must-revalidate",
    );
  } else if (storeMode === "noStore") {
    response.headers.set(
      "Cache-Control",
      "no-store, no-cache, must-revalidate",
    );
  }

  response.headers.set("Pragma", "no-cache");
  response.headers.set("Vary", "Cookie");

  if (options.etag) {
    response.headers.set("ETag", `"${options.etag}"`);
  }
}

export type UpstreamFileResponseOptions = {
  fallbackContentType?: string;
  fallbackContentDisposition?: string;
};

/**
 * Proxies an upstream file/stream `Response` to the Hub client without buffering
 * the body. On API failure, returns a JSON `{ error, traceId }` payload matching
 * existing export route handlers; `traceId` is the API's support reference.
 */
export function toUpstreamFileResponse(
  result: ApiResult<Response>,
  options: UpstreamFileResponseOptions = {},
): Response {
  if (ApiResult.isError(result)) {
    const { message, details } = result.error;
    const body = { error: message, traceId: details?.traceId };
    return new Response(JSON.stringify(body), {
      status: result.error.details?.statusCode ?? 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  return proxyFile(result.data, options);
}

function proxyFile(upstream: Response, options: UpstreamFileResponseOptions) {
  const contentType =
    upstream.headers.get("Content-Type") ??
    options.fallbackContentType ??
    "application/octet-stream";
  const contentDisposition =
    upstream.headers.get("Content-Disposition") ??
    options.fallbackContentDisposition ??
    "attachment";

  const headers = new Headers({
    "Content-Type": contentType,
    "Content-Disposition": contentDisposition,
  });
  // Fetch decodes compressed bodies; their upstream length describes different bytes.
  const length = upstream.headers.get("Content-Length");
  if (length && !upstream.headers.has("Content-Encoding"))
    headers.set("Content-Length", length);
  return new Response(upstream.body, { status: upstream.status, headers });
}
