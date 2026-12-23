import { getSession } from "@/features/auth";
import type { FormTokenCookieStore } from "@/features/public-form/infrastructure/cookie-store";
import {
  ApiResult,
  EndatixApi,
  ERROR_CODE,
  type Submission,
} from "@/lib/endatix-api";
import type { OpenSubmissionTokens } from "@/lib/endatix-api/submissions/types";
import { Result } from "@/lib/result";
import { isAccessToken } from "@/lib/utils";
import {
  refusal as refusalOf,
  refuseOtherResponse,
  type ShownResponse,
} from "./shown-response";
import {
  toSubmissionOperation,
  type SubmissionOperationResult,
} from "./submit-form-operation";

/**
 * Records that the respondent opened the form, so the submission's time starts here rather than
 * at the first answer. It resolves the token the way a save does: the URL token, else the
 * cookie's. With none it creates the submission and keeps its token in the cookie, so the saves
 * that follow update it. A cookie token the API no longer accepts starts a new submission, as a
 * save would.
 * @param formId - The form the respondent opened.
 * @param tokenStore - The form token cookie store.
 * @param urlToken - The URL token (a share link's); the cookie is then left alone.
 * @param shown - The response the page shows. When it can't be resumed, the open is refused.
 */
export async function openSubmissionOperation(
  formId: string,
  tokenStore: FormTokenCookieStore,
  urlToken?: string,
  shown?: ShownResponse,
): Promise<SubmissionOperationResult> {
  if (urlToken) {
    return resume(formId, urlToken);
  }

  const refusal = refuseOtherResponse(tokenStore, formId, shown);
  if (refusal) {
    return refusal;
  }

  const token = storedToken(tokenStore, formId);
  if (!token) {
    return createOnOpen(formId, tokenStore);
  }

  const resumed = await resume(formId, token);
  if (!shown && isStaleSubmissionToken(token, resumed)) {
    tokenStore.deleteToken(formId);
    return createOnOpen(formId, tokenStore);
  }

  // A cookie that does not say which response its token belongs to: the API does.
  if (
    shown &&
    ApiResult.isSuccess(resumed) &&
    resumed.data.submissionId !== shown.submissionId
  ) {
    return refusalOf(ERROR_CODE.SUBMISSION_REPLACED);
  }

  return ApiResult.isSuccess(resumed)
    ? ApiResult.success({ ...resumed.data, isKept: true })
    : resumed;
}

async function resume(
  formId: string,
  token: string,
): Promise<SubmissionOperationResult> {
  const endatix = new EndatixApi(await getSession());
  return toOperationResult(
    await endatix.submissions.public.open(formId, tokensFor(token)),
  );
}

function toOperationResult(
  opened: ApiResult<Submission>,
): SubmissionOperationResult {
  return ApiResult.isSuccess(opened)
    ? ApiResult.success(toSubmissionOperation(opened.data))
    : opened;
}

/** The cookie's own submission token, refused because its submission ended or expired. */
function isStaleSubmissionToken(
  cookieToken: string,
  resumed: SubmissionOperationResult,
): boolean {
  return (
    ApiResult.isError(resumed) &&
    !isAccessToken(cookieToken) &&
    resumed.error.errorCode === ERROR_CODE.SUBMISSION_TOKEN_INVALID
  );
}

async function createOnOpen(
  formId: string,
  tokenStore: FormTokenCookieStore,
): Promise<SubmissionOperationResult> {
  const endatix = new EndatixApi(await getSession());
  const created = await endatix.submissions.public.open(formId, {});
  if (ApiResult.isSuccess(created) && created.data.token) {
    tokenStore.setToken({
      formId,
      token: created.data.token,
      submissionId: created.data.id,
    });
  }

  return toOperationResult(created);
}

function storedToken(
  tokenStore: FormTokenCookieStore,
  formId: string,
): string | undefined {
  const stored = tokenStore.getToken(formId);
  return Result.isSuccess(stored) ? stored.value : undefined;
}

function tokensFor(token: string): OpenSubmissionTokens {
  return isAccessToken(token)
    ? { accessToken: token }
    : { submissionToken: token };
}
