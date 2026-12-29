import { z } from "zod";
import type { FormTokenCookieStore } from "@/features/public-form/infrastructure/cookie-store";
import { getSession } from "@/features/auth";
import { collectionDisposition } from "@/features/submissions/domain";
import { ApiResult, EndatixApi, ERROR_CODE } from "@/lib/endatix-api";
import { getErrorMessageWithFallback } from "@/lib/endatix-api/shared/error-codes";
import { Result } from "@/lib/result";
import { isAccessToken } from "@/lib/utils";
import { createEndatixIdSchema } from "@/lib/utils/type-validators";
import { FINISHED_BEFORE_LINK, REPLACED_BY_LINK } from "./replaced-by-link";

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

  // First, because the other refusals offer a way on. Only the link continues its response.
  if (
    tokenStore.getAccessToken(formId) &&
    tokenStore.getSubmissionId(formId) !== shown.submissionId
  ) {
    return refuseReplacedByLink(tokenStore.isFinished(shown.submissionId));
  }

  if (tokenStore.isFinished(shown.submissionId)) {
    return refusal(ERROR_CODE.SUBMISSION_ENDED);
  }

  if (tokenStore.needsSignIn(formId, shown.submissionId)) {
    return refusal(ERROR_CODE.SUBMISSION_SIGN_IN_REQUIRED);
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

/**
 * Why the first save of a page that shows no response waits for the person: the cookie holds one that is
 * still open, and they choose how to go on. Undefined when there is none, or it can't be continued.
 */
export async function refuseUnshownResponse(
  tokenStore: FormTokenCookieStore,
  formId: string,
): Promise<ApiResult<never> | undefined> {
  const token = tokenStore.getToken(formId);
  if (Result.isError(token)) return undefined;
  if (isAccessToken(token.value)) {
    return refuseReplacedByLink();
  }

  const endatix = new EndatixApi(await getSession());
  const held = await endatix.submissions.public.getByToken(formId, token.value);
  if (ApiResult.isSuccess(held)) {
    const { id, collectionStatus, isComplete } = held.data;
    if (
      collectionDisposition(collectionStatus, isComplete === true) === "open"
    ) {
      return refusal(ERROR_CODE.SUBMISSION_REPLACED);
    }
    // Ended elsewhere, and its token still reads it: nothing to go on with.
    tokenStore.finish(formId, id);
    return undefined;
  }

  const isGone = held.error.errorCode === ERROR_CODE.SUBMISSION_TOKEN_INVALID;
  return isGone ? undefined : held;
}

const refuseReplacedByLink = (isFinished = false): ApiResult<never> =>
  ApiResult.validationError(
    "A personal link to this form was opened in this browser.",
    isFinished ? FINISHED_BEFORE_LINK : REPLACED_BY_LINK,
  );

/** The refusal that a save or an open for this page's response gets. */
export function refusal(errorCode: string): ApiResult<never> {
  return ApiResult.validationError(
    getErrorMessageWithFallback(errorCode),
    errorCode,
  );
}
