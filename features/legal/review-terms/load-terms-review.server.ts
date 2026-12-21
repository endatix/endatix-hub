import "server-only";
import type { EndatixApi } from "@/lib/endatix-api";
import type {
  PublishedLegalDocument,
  TermsStanding,
} from "@/lib/endatix-api/legal/types";
import { Result, type ResultType } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";
import { requireLegalApi } from "../shared/require-legal-api.server";

export type TermsReviewAction = "accept" | "accepted" | "admin-only";

export type TermsReview =
  | { state: "off" }
  | { state: "unavailable"; message: string }
  | {
      state: "ready";
      terms: PublishedLegalDocument;
      action: TermsReviewAction;
    };

const UNAVAILABLE = "The Terms are temporarily unavailable. Try again.";
const LOG = {
  fallbackMessage: UNAVAILABLE,
  logMessage: "Reading the Terms for review failed.",
  loggerName: "legal.review",
};

/** What the review page shows: the current Terms and whether the caller may accept them. */
export async function loadTermsReview(): Promise<TermsReview> {
  const api = await requireLegalApi();
  if (Result.isError(api)) return { state: "off" };
  const [terms, standing] = await readReview(api.value);
  if (Result.isError(terms) && terms.statusCode === 404)
    return { state: "unavailable", message: "No Terms are published yet." };
  if (Result.isError(terms) || Result.isError(standing))
    return { state: "unavailable", message: UNAVAILABLE };
  return {
    state: "ready",
    terms: terms.value,
    action: reviewAction(standing.value),
  };
}

async function readReview(api: EndatixApi) {
  const reads = await Promise.all([
    api.legal.getPublished("terms"),
    api.legal.getStanding(),
  ]);
  return reads.map((read) => toResult<unknown>(read, LOG)) as [
    ResultType<PublishedLegalDocument>,
    ResultType<TermsStanding>,
  ];
}

/** Reads `pending`, like the banner: an agreement covers an organization without a receipt. */
function reviewAction({
  canAccept,
  pending,
}: TermsStanding): TermsReviewAction {
  if (!canAccept) return "admin-only";
  return pending === "material" || pending === "minor" ? "accept" : "accepted";
}
