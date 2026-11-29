import { getPostHog } from "@/features/analytics/posthog/server/node-client";
import { getSession } from "@/features/auth";
import { FormTokenCookieStore } from "@/features/public-form/infrastructure/cookie-store";
import { collectionDisposition } from "@/features/submissions/domain";
import { SubmissionData } from "@/features/submissions/types";
import { ApiResult, EndatixApi, ERROR_CODE } from "@/lib/endatix-api";
import type { ApiError } from "@/lib/endatix-api/shared/api-result";
import {
  getErrorMessageWithFallback,
  REFUSED_TOKEN_CODES,
} from "@/lib/endatix-api/shared/error-codes";
import type { Submission } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import { isAccessToken } from "@/lib/utils";
import type { SubmissionTarget } from "./submission-target";

export type SubmissionOperation = {
  submissionId: string;
  formDefinitionId?: string;
  resumed?: boolean;
  savedAnswers?:string;
  savedPage?:number;
  savedMetadata?:string;
  isComplete?: boolean;
  status?: string;
  completedAt?: string;
};

export type SubmissionOperationResult = ApiResult<SubmissionOperation>;

function logApiError<T>(
  result: ApiResult<T>,
  properties: Record<string, unknown>,
): ApiResult<T> {
  if (ApiResult.isError(result)) {
    getPostHog()?.captureException(result.error, { properties });
  }

  return result;
}

export function toSubmissionOperation(
  submission: Submission,
): SubmissionOperation {
  const completedAt = submission.completedAt
    ? new Date(submission.completedAt)
    : undefined;

  return {
    submissionId: submission.id,
    isComplete: submission.isComplete,
    status: submission.status,
    completedAt:
      completedAt && !Number.isNaN(completedAt.getTime())
        ? completedAt.toISOString()
        : undefined,
  };
}

function syncSubmissionCookie(
  formId: string,
  submissionData: SubmissionData,
  tokenStore: FormTokenCookieStore,
  submission: Submission,
  syncCookies: boolean,
  token?: string,
): void {
  if (!syncCookies) {
    return;
  }

  const isFinished =
    submissionData.isComplete === true ||
    submissionData.collectionOutcome !== undefined ||
    collectionDisposition(
      submission.collectionStatus,
      submission.isComplete === true,
    ) !== "open";
  if (isFinished) {
    tokenStore.deleteToken(formId);
    return;
  }

  if (token) {
    tokenStore.setToken({ formId, token });
  }
}

function finalizeCreateResult(
  formId: string,
  submissionData: SubmissionData,
  tokenStore: FormTokenCookieStore,
  createResult: ApiResult<Submission>,
): SubmissionOperationResult {
  if (ApiResult.isSuccess(createResult)) {
    syncSubmissionCookie(
      formId,
      submissionData,
      tokenStore,
      createResult.data,
      true,
      createResult.data.token,
    );

    return ApiResult.success(toSubmissionOperation(createResult.data));
  }

  if (createResult.error.errorCode === ERROR_CODE.SUBMISSION_TOKEN_INVALID) {
    tokenStore.deleteToken(formId);
  }

  return logApiError(createResult, { formId });
}

/**
 * Submits a form by either updating an existing submission or creating a new one.
 * @param formId - The ID of the form.
 * @param submissionData - The submission data.
 * @param tokenStore - The token store.
 * @param urlToken - The URL token.
 * @returns The submission operation result.
 */
export async function submitFormOperation(
  formId: string,
  submissionData: SubmissionData,
  tokenStore: FormTokenCookieStore,
  target?: SubmissionTarget,
): Promise<SubmissionOperationResult> {
  const input = {formId, submissionData, tokenStore};
  const urlToken = typeof target === "object" ? target.urlToken : target;
  const saved = tokenStore.getToken(formId);
  const token = urlToken ?? (Result.isSuccess(saved) ? saved.value : undefined);
  if (typeof target === "object") {
    if (!token) return ApiResult.conflictError("This response changed. Reopen the form.");
    return updateOpenedSubmission(input,{token,expected:target.openedSubmissionId,syncCookies:!urlToken});
  }
  return token ? updateExistingSubmissionViaToken(input, token, {syncCookies:!urlToken, recoverExpired:!urlToken})
    : createSubmission(formId,submissionData,tokenStore);
}

async function updateOpenedSubmission(
  input:CookieUpdate, {token,expected,syncCookies}:{token:string;expected:string;syncCookies:boolean},
): Promise<SubmissionOperationResult> {
  const api = new EndatixApi(await getSession());
  const reads = api.submissions.public;
  const bound = isAccessToken(token)
    ? await reads.getByAccessToken(input.formId,token) : await reads.getByToken(input.formId,token);
  if (!bound.success) return bound;
  if (bound.data.id !== expected) return ApiResult.conflictError("This response changed. Reopen the form.");
  return updateExistingSubmissionViaToken(input,token,{syncCookies,recoverExpired:false});
}

async function updateExistingSubmissionViaToken(
  {formId,submissionData,tokenStore}: CookieUpdate,
  token: string,
  {syncCookies,recoverExpired}: {syncCookies:boolean;recoverExpired:boolean},
): Promise<SubmissionOperationResult> {
  const endatix = new EndatixApi(await getSession());
  const updateResult = isAccessToken(token)
    ? await endatix.submissions.public.updateByAccessToken(
        formId,
        token,
        submissionData,
      )
    : await endatix.submissions.public.updateByToken(
        formId,
        token,
        submissionData,
      );

  if (ApiResult.isError(updateResult)) {
    const recoverable =
      recoverExpired &&
      updateResult.error.errorCode === ERROR_CODE.SUBMISSION_TOKEN_INVALID;
    return recoverable
      ? recoverWithNewSubmission({ formId, submissionData, tokenStore })
      : logApiError<SubmissionOperation>(withRespondentCopy(updateResult), {
          formId,
        });
  }

  // An access token stays: the opaque token in the response follows the form's privacy.
  const resumeToken = isAccessToken(token)
    ? token
    : (updateResult.data.token ?? token);
  syncSubmissionCookie(
    formId,
    submissionData,
    tokenStore,
    updateResult.data,
    syncCookies,
    resumeToken,
  );

  return ApiResult.success(toSubmissionOperation(updateResult.data));
}

/**
 * A refused link token (expired, revoked) says so in the respondent's words, not the API's. The
 * token stays in the cookie: the page then tells the person to reopen their link, and no save
 * falls through to a new, unattributed submission.
 */
function withRespondentCopy(updateError: ApiError): ApiError {
  const { errorCode } = updateError.error;
  return errorCode && REFUSED_TOKEN_CODES.has(errorCode)
    ? {
        ...updateError,
        error: {
          ...updateError.error,
          message: getErrorMessageWithFallback(errorCode),
        },
      }
    : updateError;
}

type CookieUpdate = {
  formId: string;
  submissionData: SubmissionData;
  tokenStore: FormTokenCookieStore;
};

/** An expired cookie submission token starts a new submission. */
async function recoverWithNewSubmission({
  formId,
  submissionData,
  tokenStore,
}: CookieUpdate): Promise<SubmissionOperationResult> {
  tokenStore.deleteToken(formId);
  const recoveryResult = await createSubmission(
    formId,
    submissionData,
    tokenStore,
  );

  if (ApiResult.isError(recoveryResult)) {
    logApiError(recoveryResult, { formId });
  }

  return recoveryResult;
}

async function createSubmission(
  formId: string,
  submissionData: SubmissionData,
  tokenStore: FormTokenCookieStore,
): Promise<SubmissionOperationResult> {
  const endatix = new EndatixApi(await getSession());

  return finalizeCreateResult(
    formId,
    submissionData,
    tokenStore,
    await endatix.submissions.public.create(formId, submissionData),
  );
}
