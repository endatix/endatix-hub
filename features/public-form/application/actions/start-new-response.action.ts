"use server";

import { FormTokenCookieStore } from "@/features/public-form/infrastructure/cookie-store";
import { Result, type ResultType } from "@/lib/result";
import { cookies } from "next/headers";

/**
 * Forgets the respondent's saved submission for this form, so the next load
 * starts a new one. The page renders without the cookie only after this runs:
 * a server component cannot delete cookies.
 * @param submissionId - The response the page showed. Another one, which another tab started, is kept.
 */
export async function startNewResponseAction(
  formId: string,
  submissionId?: string,
): Promise<ResultType<void>> {
  const tokenStore = new FormTokenCookieStore(await cookies());
  const current = tokenStore.getSubmissionId(formId);
  if (submissionId && current && current !== submissionId) {
    return Result.success(void 0);
  }

  return tokenStore.deleteToken(formId);
}
