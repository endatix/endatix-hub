import "server-only";
import { EndatixApi, isNotFoundError } from "@/lib/endatix-api";
import type {
  PublishedLegalDocument,
  TermsStanding,
} from "@/lib/endatix-api/legal/types";
import { termsAcceptanceEnabled } from "@/lib/feature-flags/flags";

export type TermsReviewAction = "accept" | "accepted" | "admin-only";

export type TermsReview =
  | { state: "off" }
  | { state: "unavailable"; message: string }
  | {
      state: "ready";
      terms: PublishedLegalDocument;
      action: TermsReviewAction;
    };

/** What the review page shows: the current Terms and whether the caller may accept them. */
export async function loadTermsReview(
  accessToken: string,
): Promise<TermsReview> {
  if (!(await termsAcceptanceEnabled())) return { state: "off" };
  const api = new EndatixApi(accessToken);
  const [terms, standing] = await Promise.all([
    api.legal.getPublished("terms"),
    api.legal.getStanding(),
  ]);
  if (isNotFoundError(terms))
    return { state: "unavailable", message: "No Terms are published yet." };
  if (!terms.success || !standing.success)
    return {
      state: "unavailable",
      message: "The Terms are temporarily unavailable. Try again.",
    };
  return {
    state: "ready",
    terms: terms.data,
    action: reviewAction(standing.data),
  };
}

function reviewAction({
  canAccept,
  pending,
}: TermsStanding): TermsReviewAction {
  if (!canAccept) return "admin-only";
  return pending === "material" || pending === "minor" ? "accept" : "accepted";
}
