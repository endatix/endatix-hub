import { REFUSED_TOKEN_CODES } from "@/lib/endatix-api/shared/error-codes";

/** Why a `/view` or `/edit` submission link could not open. */
export type SubmissionLinkErrorKind =
  | "invalidLink"
  | "tokenRequired"
  | "forbidden"
  /** Any rejected token - expired or not genuine. The page does not say which. */
  | "expired"
  | "notFound"
  /** The submission can no longer be changed. Does not say why. */
  | "locked"
  | "formUnavailable";

/**
 * Maps a failed access-token submission load onto a page. A tampered or truncated
 * token lands on the same page as an expired one, never on "not found": that page
 * suggests the submission was deleted, and a distinct answer tells a guesser which
 * check failed.
 */
export function getSubmissionLinkFailureKind(failure: {
  message: string;
  errorCode?: string;
}): SubmissionLinkErrorKind {
  const message = failure.message.toLowerCase();

  if (
    (failure.errorCode && REFUSED_TOKEN_CODES.has(failure.errorCode)) ||
    message.includes("expired") ||
    message.includes("invalid access token")
  ) {
    return "expired";
  }

  if (message.includes("permission") || message.includes("forbidden")) {
    return "forbidden";
  }

  return "notFound";
}
