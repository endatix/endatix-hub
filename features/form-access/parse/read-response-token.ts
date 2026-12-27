import { cookies } from "next/headers";
import { FormTokenCookieStore } from "@/features/public-form/infrastructure/cookie-store";
import { Result } from "@/lib/result";
import { isAccessToken } from "@/lib/utils";
import type { FormStorageTokenType, ResponseToken } from "../types";

/**
 * The token of the respondent's own response, from the httpOnly form cookie. It stays on the server:
 * never put it in props, a response body or a log.
 */
export async function readResponseToken(
  formId: string,
): Promise<ResponseToken | undefined> {
  const stored = new FormTokenCookieStore(await cookies()).getToken(formId);
  return Result.isSuccess(stored)
    ? { token: stored.value, tokenType: tokenTypeOf(stored.value) }
    : undefined;
}

export function tokenTypeOf(token: string): FormStorageTokenType {
  return isAccessToken(token) ? "AccessToken" : "SubmissionToken";
}
