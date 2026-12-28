import { respondentTokenStore } from "@/features/public-form/infrastructure/respondent-token-store.server";
import { Result } from "@/lib/result";
import { isAccessToken } from "@/lib/utils";
import type { FormStorageTokenType, ResponseToken } from "../types";

/**
 * The token of the respondent's own response, from the httpOnly form cookie. It stays on the server:
 * never put it in props, a response body or a log.
 * @param shownId - The ID of the response that the page shows, when it names one.
 */
export async function readResponseToken(
  formId: string,
  shownId?: string,
): Promise<ResponseToken | undefined> {
  const tokenStore = await respondentTokenStore(formId, shownId);
  const stored = tokenStore.getToken(formId);
  return Result.isSuccess(stored)
    ? { token: stored.value, tokenType: tokenTypeOf(stored.value) }
    : undefined;
}

export function tokenTypeOf(token: string): FormStorageTokenType {
  return isAccessToken(token) ? "AccessToken" : "SubmissionToken";
}
