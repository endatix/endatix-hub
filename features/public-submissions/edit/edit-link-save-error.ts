import { REFUSED_TOKEN_CODES } from "@/lib/endatix-api/shared/error-codes";

export const EDIT_LINK_EXPIRED_MESSAGE =
  "Your access link has expired. Please request a new one.";
export const EDIT_LINK_SAVE_FAILED_MESSAGE = "Failed to save changes";

/** The toast a failed edit-link save shows: a refused token needs a new link, anything else may be retried. */
export function editLinkSaveErrorMessage(error: {
  message: string;
  errorCode?: string;
}): string {
  const refused =
    (error.errorCode !== undefined &&
      REFUSED_TOKEN_CODES.has(error.errorCode)) ||
    error.message.toLowerCase().includes("expired");
  return refused ? EDIT_LINK_EXPIRED_MESSAGE : EDIT_LINK_SAVE_FAILED_MESSAGE;
}
