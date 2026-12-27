import { z } from "zod";
import type { FormTokenCookieStore } from "@/features/public-form/infrastructure/cookie-store";
import { ApiResult, ERROR_CODE } from "@/lib/endatix-api";
import { getErrorMessageWithFallback } from "@/lib/endatix-api/shared/error-codes";
import { Result } from "@/lib/result";
import { createEndatixIdSchema } from "@/lib/utils/type-validators";

/** The response a page shows, as the page names it: by ID, never by token. */
export const ShownResponseSchema = z.object({
  submissionId: createEndatixIdSchema("submissionId"),
  /**
   * The cookie held this response before. An embed whose browser drops the cookie never sees that, so a
   * missing cookie says nothing there.
   */
  isKept: z.boolean(),
});

export type ShownResponse = z.infer<typeof ShownResponseSchema>;

/**
 * Why the cookie's token may not be used for the response on screen; undefined when it may. Another tab
 * can have finished that response or started a new one, and the cookie can be gone.
 */
export function refuseOtherResponse(
  tokenStore: FormTokenCookieStore,
  formId: string,
  shown: ShownResponse | undefined,
): ApiResult<never> | undefined {
  if (!shown) {
    return undefined;
  }

  if (tokenStore.isFinished(shown.submissionId)) {
    return refusal(ERROR_CODE.SUBMISSION_ENDED);
  }

  if (Result.isError(tokenStore.getToken(formId))) {
    return shown.isKept
      ? refusal(ERROR_CODE.SUBMISSION_TOKEN_INVALID)
      : undefined;
  }

  const kept = tokenStore.getSubmissionId(formId);
  return kept && kept !== shown.submissionId
    ? refusal(ERROR_CODE.SUBMISSION_REPLACED)
    : undefined;
}

/** The refusal that a save or an open for this page's response gets. */
export function refusal(errorCode: string): ApiResult<never> {
  return ApiResult.validationError(
    getErrorMessageWithFallback(errorCode),
    errorCode,
  );
}
