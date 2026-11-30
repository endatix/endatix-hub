import { ERROR_CODE, REFUSED_TOKEN_CODES } from "@/lib/endatix-api/shared/error-codes";

export interface PublicationInterruption {
  reason: "auth" | "forbidden" | "modeChanged" | "unavailable";
  message: string;
  publicationId?: string;
}

interface Failure { message: string; statusCode?: number; errorCode?: string }

export function lostAdmissionResponse({ errorCode, statusCode }: Failure) {
  return errorCode === ERROR_CODE.NETWORK_ERROR || errorCode === ERROR_CODE.JSON_PARSE_ERROR ||
    (errorCode === ERROR_CODE.UNKNOWN_ERROR && !statusCode);
}

export function accessInterruption({statusCode, errorCode}: Failure): PublicationInterruption["reason"] | undefined {
  if (errorCode === "editor_mode_changed") return "modeChanged";
  if (statusCode === 403 || errorCode === ERROR_CODE.ACCESS_FORBIDDEN) return "forbidden";
  if (statusCode === 401 || errorCode === ERROR_CODE.AUTHENTICATION_REQUIRED || (errorCode && REFUSED_TOKEN_CODES.has(errorCode))) return "auth";
}

export function pollInterruption(error: Failure) {
  const access = accessInterruption(error);
  if (access) return access;
  const status = error.statusCode;
  if (status && status >= 400 && status < 500 && ![408, 425, 429].includes(status)) return "unavailable";
  if (!status && error.errorCode === ERROR_CODE.VALIDATION_ERROR) return "unavailable";
}
