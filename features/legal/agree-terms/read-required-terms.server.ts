import { EndatixApi } from "@/lib/endatix-api";
import type { PublishedLegalDocument } from "@/lib/endatix-api/legal/types";
import { Result } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";

/**
 * The Terms a public form must ask about: the current version while Terms are
 * Required, else null. A failed read also shows no box; the API still refuses a
 * form without agreement, and that refusal reads again.
 */
export async function readRequiredTerms(): Promise<PublishedLegalDocument | null> {
  const terms = toResult(await new EndatixApi().legal.getPublished("terms"), {
    logMessage: "Reading the current Terms failed.",
    loggerName: "legal.agree-terms",
  });
  return Result.isSuccess(terms) && terms.value.required ? terms.value : null;
}
