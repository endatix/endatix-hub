import {
  DEFAULT_ERROR_MESSAGE,
  ERROR_CODE,
  getErrorMessage,
  getErrorMessageWithFallback,
  isKnownErrorCode,
} from "./error-codes";

// API-specific error types
export enum ApiErrorType {
  NetworkError = "NetworkError", // Network issues e.g. connection error, gateway timeout, etc.
  AuthError = "AuthError", // Authentication issues e.g. invalid credentials, etc.
  ForbiddenError = "ForbiddenError", // Forbidden error e.g. user does not have permission to access the resource
  ValidationError = "ValidationError", // Client data issues e.g. validation issues or bad request
  ConflictError = "ConflictError", // Resource conflict e.g. duplicate submission
  PreconditionFailed = "PreconditionFailed", // 412: the If-Match version is no longer current
  PreconditionRequired = "PreconditionRequired", // 428: the write sent no If-Match
  ServerError = "ServerError", // Server issues e.g. internal server error
  NotFoundError = "NotFoundError", // Resource not found e.g. form not found
  RateLimitError = "RateLimitError", // Rate limit exceeded e.g. too many requests
  JsonParseError = "JsonParseError", // JSON parse error
  UnknownError = "UnknownError", // Unknown error
}

export interface ApiErrorDetails {
  statusCode?: number;
  endpoint?: string;
  method?: string;
  details?: string;
  retryAfter?: number;
  /** Correlation id from RFC7807 ProblemDetails when the API returns one. */
  traceId?: string;
  /** ProblemDetails `title`, kept apart from `detail` so a host denial can show both. */
  problemTitle?: string;
  /** Media type of the error response, without parameters. */
  problemMediaType?: string;
  /** The resource a 409 ran into, e.g. the existing submission of `submission_exists`. */
  existingId?: string;
  /** How many people a `repeat_responses` 409 counted with more than one response. */
  peopleWithSeveral?: number;
  previousSchemaRetained?: boolean;
  /** The current Version a 412 names, so the caller can read it again and retry. */
  version?: string;
  /** The `ETag` header of a 412, as sent (quoted). */
  eTag?: string;
  /** A 412's problem extension members, unchecked; read them with `preconditionPayload`. */
  payload?: Record<string, unknown>;
  /** Undici/Node `error.cause.code` when `fetch` throws (e.g. ETIMEDOUT). */
  causeCode?: string;
  /** Undici/Node `error.cause.name` when `fetch` throws. */
  causeName?: string;
  /** The browser was offline when the call started, so the server never got it. */
  isUnsent?: true;
}

// Simple, self-contained Result types
export type ApiSuccess<T> = {
  success: true;
  data: T;
};

/**
 * This is the shape of the error object returned from the API.
 * @param type The type of error
 * @param message The user friendly error message
 * @param errorCode The error code
 * @param details Details about the error - may contain context
 * @param fields Key-value pairs of form fields with individual error messages
 */
export type ApiError = {
  success: false;
  error: {
    type: ApiErrorType;
    message: string;
    errorCode?: string;
    details?: ApiErrorDetails;
    fields?: Record<string, string[]>;
  };
};

export type ApiResult<T> = ApiSuccess<T> | ApiError;

/** A 412. Keeps the `type` discriminant, so a false guard leaves every other error in the union. */
export type PreconditionFailedError = ApiError & {
  error: ApiError["error"] & { type: ApiErrorType.PreconditionFailed };
};

/** A 428, narrowed the same way as `PreconditionFailedError`. */
export type PreconditionRequiredError = ApiError & {
  error: ApiError["error"] & { type: ApiErrorType.PreconditionRequired };
};

export const ApiResult = {
  success: <T>(data: T): ApiSuccess<T> => ({
    success: true,
    data,
  }),

  networkError: <T>(
    message?: string,
    details?: ApiErrorDetails,
  ): ApiResult<T> => ({
    success: false,
    error: {
      type: ApiErrorType.NetworkError,
      message: message || getErrorMessageWithFallback(ERROR_CODE.NETWORK_ERROR),
      errorCode: ERROR_CODE.NETWORK_ERROR,
      details,
    },
  }),

  authError: <T>(
    message?: string,
    errorCode?: string,
    details?: ApiErrorDetails,
  ): ApiResult<T> => ({
    success: false,
    error: {
      type: ApiErrorType.AuthError,
      message:
        message ||
        getErrorMessageWithFallback(ERROR_CODE.AUTHENTICATION_REQUIRED),
      errorCode: errorCode || ERROR_CODE.AUTHENTICATION_REQUIRED,
      details,
    },
  }),

  forbiddenError: <T>(
    message?: string,
    errorCode?: string,
    details?: ApiErrorDetails,
  ): ApiResult<T> => ({
    success: false,
    error: {
      type: ApiErrorType.ForbiddenError,
      message:
        message || getErrorMessageWithFallback(ERROR_CODE.ACCESS_FORBIDDEN),
      errorCode: errorCode || ERROR_CODE.ACCESS_FORBIDDEN,
      details,
    },
  }),

  validationError: <T>(
    message?: string,
    errorCode?: string,
    details?: ApiErrorDetails,
    fields?: Record<string, string[]>,
  ): ApiResult<T> => ({
    success: false,
    error: {
      type: ApiErrorType.ValidationError,
      message:
        message || getErrorMessageWithFallback(ERROR_CODE.VALIDATION_ERROR),
      errorCode: errorCode || ERROR_CODE.VALIDATION_ERROR,
      details,
      fields,
    },
  }),

  conflictError: <T>(
    message?: string,
    details?: ApiErrorDetails,
    errorCode?: string,
  ): ApiResult<T> => ({
    success: false,
    error: {
      type: ApiErrorType.ConflictError,
      message: message || getErrorMessageWithFallback(ERROR_CODE.CONFLICT),
      errorCode: errorCode || ERROR_CODE.CONFLICT,
      details,
    },
  }),

  /** 412: the If-Match version is no longer current; details carry the current one. */
  preconditionFailed: <T>(
    message?: string,
    details?: ApiErrorDetails,
    errorCode?: string,
  ): ApiResult<T> => ({
    success: false,
    error: {
      type: ApiErrorType.PreconditionFailed,
      message:
        message || getErrorMessageWithFallback(ERROR_CODE.PRECONDITION_FAILED),
      errorCode: errorCode || ERROR_CODE.PRECONDITION_FAILED,
      details,
    },
  }),

  /** 428: the write sent no If-Match, a Hub bug rather than a race. */
  preconditionRequired: <T>(
    message?: string,
    details?: ApiErrorDetails,
    errorCode?: string,
  ): ApiResult<T> => ({
    success: false,
    error: {
      type: ApiErrorType.PreconditionRequired,
      message:
        message ||
        getErrorMessageWithFallback(ERROR_CODE.PRECONDITION_REQUIRED),
      errorCode: errorCode || ERROR_CODE.PRECONDITION_REQUIRED,
      details,
    },
  }),

  serverError: <T>(
    message?: string,
    details?: ApiErrorDetails,
    errorCode?: string,
  ): ApiResult<T> => ({
    success: false,
    error: {
      type: ApiErrorType.ServerError,
      message: message || getErrorMessageWithFallback(ERROR_CODE.SERVER_ERROR),
      errorCode: errorCode || ERROR_CODE.SERVER_ERROR,
      details,
    },
  }),

  notFoundError: <T>(
    message?: string,
    details?: ApiErrorDetails,
    errorCode?: string,
  ): ApiResult<T> => ({
    success: false,
    error: {
      type: ApiErrorType.NotFoundError,
      message:
        message || getErrorMessageWithFallback(ERROR_CODE.RESOURCE_NOT_FOUND),
      errorCode: errorCode || ERROR_CODE.RESOURCE_NOT_FOUND,
      details,
    },
  }),

  rateLimitError: <T>(
    message?: string,
    details?: ApiErrorDetails,
    errorCode?: string,
  ): ApiResult<T> => ({
    success: false,
    error: {
      type: ApiErrorType.RateLimitError,
      message:
        message || getErrorMessageWithFallback(ERROR_CODE.RATE_LIMIT_EXCEEDED),
      errorCode: errorCode || ERROR_CODE.RATE_LIMIT_EXCEEDED,
      details,
    },
  }),

  jsonParseError: <T>(
    message?: string,
    details?: ApiErrorDetails,
  ): ApiResult<T> => ({
    success: false,
    error: {
      type: ApiErrorType.JsonParseError,
      message:
        message || getErrorMessageWithFallback(ERROR_CODE.JSON_PARSE_ERROR),
      errorCode: ERROR_CODE.JSON_PARSE_ERROR,
      details,
    },
  }),

  unknownError: <T>(
    message?: string,
    details?: ApiErrorDetails,
    errorCode?: string,
  ): ApiResult<T> => ({
    success: false,
    error: {
      type: ApiErrorType.UnknownError,
      message: message || getErrorMessageWithFallback(ERROR_CODE.UNKNOWN_ERROR),
      errorCode: errorCode || ERROR_CODE.UNKNOWN_ERROR,
      details,
    },
  }),

  httpStatusError: <T>(
    statusCode: number,
    message?: string,
    errorCode?: string,
    details?: ApiErrorDetails,
    fields?: Record<string, string[]>,
  ): ApiResult<T> => {
    const enrichedDetails: ApiErrorDetails = {
      ...details,
      statusCode: details?.statusCode ?? statusCode,
    };

    if (statusCode >= 500 && statusCode < 600) {
      return ApiResult.serverError(message, enrichedDetails, errorCode);
    }
    const error = { message, errorCode, details: enrichedDetails, fields };
    const toError = STATUS_ERRORS[statusCode];
    if (toError) return toError(error);
    return ApiResult.unknownError(
      message ?? `HTTP ${statusCode}`,
      enrichedDetails,
      errorCode,
    );
  },

  isSuccess: <T>(result: ApiResult<T>): result is ApiSuccess<T> =>
    result.success,

  isError: <T>(result: ApiResult<T>): result is ApiError => !result.success,

  getErrorType: <T>(result: ApiResult<T>): ApiErrorType | null => {
    return result.success ? null : result.error.type;
  },

  getErrorDetails: <T>(result: ApiResult<T>): ApiErrorDetails | null => {
    return result.success ? null : result.error.details || null;
  },

  getErrorMessage: <T>(result: ApiResult<T>): string | null => {
    return result.success ? null : result.error.message;
  },

  getErrorCode: <T>(result: ApiResult<T>): string | null => {
    return result.success ? null : result.error.errorCode || null;
  },

  getUserFriendlyMessage: <T>(result: ApiResult<T>): string | null => {
    if (result.success) return null;

    if (result.error.message) {
      return result.error.message;
    }

    const errorCode = result.error.errorCode;
    if (errorCode && isKnownErrorCode(errorCode)) {
      return getErrorMessage(errorCode);
    }

    return DEFAULT_ERROR_MESSAGE;
  },
};

/** What `httpStatusError` knows of a 4xx response, already enriched with its status. */
type StatusError = {
  message?: string;
  errorCode?: string;
  details: ApiErrorDetails;
  fields?: Record<string, string[]>;
};

/** The 4xx statuses with their own error type; any other maps to `unknownError`. */
const STATUS_ERRORS: Readonly<
  Record<number, (error: StatusError) => ApiResult<never>>
> = {
  400: (e) =>
    ApiResult.validationError(
      e.message,
      e.errorCode ?? ERROR_CODE.VALIDATION_ERROR,
      e.details,
      e.fields,
    ),
  401: (e) =>
    ApiResult.authError(
      e.message,
      e.errorCode ?? ERROR_CODE.AUTHENTICATION_REQUIRED,
      e.details,
    ),
  403: (e) =>
    ApiResult.forbiddenError(
      e.message,
      e.errorCode ?? ERROR_CODE.ACCESS_FORBIDDEN,
      e.details,
    ),
  404: (e) => ApiResult.notFoundError(e.message, e.details, e.errorCode),
  409: (e) => ApiResult.conflictError(e.message, e.details, e.errorCode),
  412: (e) => ApiResult.preconditionFailed(e.message, e.details, e.errorCode),
  428: (e) => ApiResult.preconditionRequired(e.message, e.details, e.errorCode),
  429: (e) => ApiResult.rateLimitError(e.message, e.details, e.errorCode),
};

// Helper type guards for specific error types
/** A stale write: kept apart from `isConflictError`, which a 412 never matches. */
export const isPreconditionFailed = <T>(
  result: ApiResult<T>,
): result is PreconditionFailedError =>
  !result.success && result.error.type === ApiErrorType.PreconditionFailed;

export const isPreconditionRequired = <T>(
  result: ApiResult<T>,
): result is PreconditionRequiredError =>
  !result.success && result.error.type === ApiErrorType.PreconditionRequired;

export const isNetworkError = <T>(result: ApiResult<T>): boolean =>
  !result.success && result.error.type === ApiErrorType.NetworkError;

export const isAuthError = <T>(result: ApiResult<T>): boolean =>
  !result.success && result.error.type === ApiErrorType.AuthError;

export const isForbiddenError = <T>(result: ApiResult<T>): boolean =>
  !result.success && result.error.type === ApiErrorType.ForbiddenError;

export const isValidationError = <T>(result: ApiResult<T>): boolean =>
  !result.success && result.error.type === ApiErrorType.ValidationError;

export const isConflictError = <T>(result: ApiResult<T>): boolean =>
  !result.success && result.error.type === ApiErrorType.ConflictError;

export const isServerError = <T>(result: ApiResult<T>): boolean =>
  !result.success && result.error.type === ApiErrorType.ServerError;

export const isNotFoundError = <T>(result: ApiResult<T>): boolean =>
  !result.success && result.error.type === ApiErrorType.NotFoundError;

export const isRateLimitError = <T>(result: ApiResult<T>): boolean =>
  !result.success && result.error.type === ApiErrorType.RateLimitError;

// Helper functions for specific error codes
export const hasErrorCode = <T>(
  result: ApiResult<T>,
  errorCode: string,
): boolean => {
  return !result.success && result.error.errorCode === errorCode;
};

export const isRecaptchaError = <T>(result: ApiResult<T>): boolean =>
  hasErrorCode(result, ERROR_CODE.RECAPTCHA_VERIFICATION_FAILED);

export const isTokenInvalidError = <T>(result: ApiResult<T>): boolean =>
  hasErrorCode(result, ERROR_CODE.SUBMISSION_TOKEN_INVALID);

export const isFormNotFoundError = <T>(result: ApiResult<T>): boolean =>
  hasErrorCode(result, ERROR_CODE.FORM_NOT_FOUND);

// Re-export error codes for convenience
export { ERROR_CODE } from "./error-codes";
