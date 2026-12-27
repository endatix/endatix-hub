import {
  refuseOtherResponse,
  type ShownResponse,
} from "@/features/public-form/application/shown-response";
import type { FormTokenCookieStore } from "@/features/public-form/infrastructure/cookie-store";
import { collectionDisposition } from "@/features/submissions/domain";
import {
  ApiResult,
  EndatixApi,
  ERROR_CODE,
  type Submission,
} from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import { isAccessToken } from "@/lib/utils";

/**
 * `code` is the error a save would get now; without one the response is open, or nobody can tell.
 * `isKept`: the browser's cookie holds the response, and it is open.
 */
export type ShownResponseState = { code?: string; isKept?: true };

type CheckShownResponse = {
  formId: string;
  tokenStore: FormTokenCookieStore;
  shown: ShownResponse;
};

/**
 * Whether the response on screen can still be continued. It only reads: the by-token read neither renews
 * the token nor creates a response.
 */
export async function checkShownResponse({
  formId,
  tokenStore,
  shown,
}: CheckShownResponse): Promise<ApiResult<ShownResponseState>> {
  const refusal = refuseOtherResponse(tokenStore, formId, shown);
  if (refusal && ApiResult.isError(refusal)) {
    return state(refusal.error.errorCode);
  }

  const token = tokenStore.getToken(formId);
  // A personalized link has its own message, on its next save or load.
  if (Result.isError(token) || isAccessToken(token.value)) {
    return state();
  }

  const read = await new EndatixApi().submissions.public.getByToken(
    formId,
    token.value,
  );
  if (ApiResult.isError(read)) return stateOfFailedRead(read);

  const end = endOf(read.data, shown);
  return end ? state(end) : ApiResult.success({ isKept: true });
}

function stateOfFailedRead(
  read: Extract<ApiResult<Submission>, { success: false }>,
): ApiResult<ShownResponseState> {
  return read.error.errorCode === ERROR_CODE.SUBMISSION_TOKEN_INVALID
    ? state(read.error.errorCode)
    : read;
}

function endOf(submission: Submission, shown: ShownResponse) {
  if (submission.id !== shown.submissionId) {
    return ERROR_CODE.SUBMISSION_REPLACED;
  }

  const disposition = collectionDisposition(
    submission.collectionStatus,
    submission.isComplete === true,
  );
  return disposition === "open" ? undefined : ERROR_CODE.SUBMISSION_ENDED;
}

function state(code?: string): ApiResult<ShownResponseState> {
  return ApiResult.success(code ? { code } : {});
}
