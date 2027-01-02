import type { Error as ResultError } from "@/lib/result/result";

const TERMS_REQUIRED_CODE = "terms_required";

export const TERMS_CHANGED =
  "The Terms of Use changed while this page was open. Read them and tick the box again.";
export const TERMS_REQUIRED_MESSAGE =
  "Agree to the current Terms of Use to continue. Read them and tick the box.";

/**
 * What to tell a visitor whose form was refused over the Terms, else null. The
 * code is read first; a 409 without it is taken for a stale Terms version, so use
 * this only for calls with no other uncoded 409.
 */
export function termsRefusalMessage(error: ResultError): string | null {
  if (error.errorCode === TERMS_REQUIRED_CODE) return TERMS_REQUIRED_MESSAGE;
  return error.statusCode === 409 ? TERMS_CHANGED : null;
}
