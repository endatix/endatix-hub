import { ErrorType, type Error as ResultError } from "@/lib/result/result";

const TERMS_REQUIRED_CODE = "terms_required";

export const TERMS_CHANGED =
  "The Terms of Use changed while this page was open. Read them and tick the box again.";
export const TERMS_REQUIRED_MESSAGE =
  "Agree to the current Terms of Use to continue. Read them and tick the box.";

/**
 * What to tell a visitor whose form was refused over the Terms, else null. Only
 * for calls whose one 409 is a stale Terms version.
 */
export function termsRefusalMessage(error: ResultError): string | null {
  if (error.statusCode === 409) return TERMS_CHANGED;
  return error.errorType === ErrorType.ValidationError &&
    error.errorCode === TERMS_REQUIRED_CODE
    ? TERMS_REQUIRED_MESSAGE
    : null;
}
