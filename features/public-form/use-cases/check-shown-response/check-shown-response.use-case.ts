import { getSession } from "@/features/auth";
import { explainClosedForm } from "@/features/public-form/application/explain-closed-form";
import {
  refusal,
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
import { REFUSED_TOKEN_CODES } from "@/lib/endatix-api/shared/error-codes";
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
 * the token nor creates a response. On a closed form an expired response says nothing: its screen offers a
 * new response, which a closed form does not take.
 */
export async function checkShownResponse(
  query: CheckShownResponse,
): Promise<ApiResult<ShownResponseState>> {
  const checked = await readShownResponse(query);
  const isExpired =
    ApiResult.isSuccess(checked) &&
    checked.data.code === ERROR_CODE.SUBMISSION_TOKEN_INVALID;
  return isExpired && (await isClosed(query.formId)) ? state() : checked;
}

async function isClosed(formId: string): Promise<boolean> {
  const answer = await explainClosedForm(
    new EndatixApi(await getSession()),
    { formId },
    refusal(ERROR_CODE.SUBMISSION_TOKEN_INVALID),
  );
  return (
    ApiResult.isError(answer) &&
    answer.error.errorCode === ERROR_CODE.FORM_UNAVAILABLE
  );
}

async function readShownResponse({
  formId,
  tokenStore,
  shown,
}: CheckShownResponse): Promise<ApiResult<ShownResponseState>> {
  const refused = refuseOtherResponse(tokenStore, formId, shown);
  if (refused && ApiResult.isError(refused)) {
    return state(refused.error.errorCode);
  }

  const token = tokenStore.getToken(formId);
  if (Result.isError(token)) return state();

  const read = await readByToken(formId, token.value);
  if (ApiResult.isError(read)) return stateOfFailedRead(read);

  const end = endOf(read.data, shown);
  return end ? state(end) : ApiResult.success({ isKept: true });
}

/** A personalized link's token has a read of its own. */
function readByToken(formId: string, token: string) {
  const { public: submissions } = new EndatixApi().submissions;
  return isAccessToken(token)
    ? submissions.getByAccessToken(formId, token)
    : submissions.getByToken(formId, token);
}

function stateOfFailedRead(
  read: Extract<ApiResult<Submission>, { success: false }>,
): ApiResult<ShownResponseState> {
  const { errorCode } = read.error;
  const isRefused =
    errorCode === ERROR_CODE.SUBMISSION_TOKEN_INVALID ||
    REFUSED_TOKEN_CODES.has(errorCode ?? "");
  return isRefused ? state(errorCode) : read;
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
