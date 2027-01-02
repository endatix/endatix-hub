import { EndatixApi } from "@/lib/endatix-api";
import type { PublishedLegalDocument } from "@/lib/endatix-api/legal/types";
import { ApiErrorType } from "@/lib/endatix-api/shared/api-result";
import { Result } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";

/**
 * The Terms a public form must ask about: the current version while Terms are
 * Required, else null. "unreadable" when the read failed: the form shows no box,
 * and the API still refuses a form without agreement.
 */
export async function readRequiredTerms(): Promise<
  PublishedLegalDocument | "unreadable" | null
> {
  const read = await new EndatixApi().legal.getPublished("terms");
  const terms = toResult(read, {
    logMessage: "Reading the current Terms failed.",
    loggerName: "legal.agree-terms",
  });
  if (Result.isSuccess(terms)) return terms.value.required ? terms.value : null;
  // Nothing published yet is an answer: there is nothing to agree to.
  return !read.success && read.error.type === ApiErrorType.NotFoundError
    ? null
    : "unreadable";
}
