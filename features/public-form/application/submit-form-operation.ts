import { getPostHog } from "@/features/analytics/posthog/server/node-client";
import { getSession } from "@/features/auth";
import { explainClosedForm } from "@/features/public-form/application/explain-closed-form";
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
import {
  refuseOtherResponse,
  refuseUnshownResponse,
  type ShownResponse,
} from "./shown-response";

export type SubmissionOperation = {
  submissionId: string;
  isComplete?: boolean;
  status?: string;
  completedAt?: string;
  /** The request's cookie already held this response, so a cookie without it later means that it is gone. */
  isKept?: true;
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
    tokenStore.finish(formId, submission.id);
    return;
  }

  if (token) {
    tokenStore.setToken({ formId, token, submissionId: submission.id });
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
 * @param shown - The response the page shows; the save never goes to another one. `null` when it shows none.
 * @returns The submission operation result.
 */
export async function submitFormOperation(
  formId: string,
  submissionData: SubmissionData,
  tokenStore: FormTokenCookieStore,
  urlToken?: string,
  shown?: ShownResponse | null,
): Promise<SubmissionOperationResult> {
  if (urlToken) {
    return updateExistingSubmissionViaToken(
      formId,
      urlToken,
      submissionData,
      tokenStore,
    );
  }

  const refusal =
    shown === null
      ? await refuseUnshownResponse(tokenStore, formId)
      : refuseOtherResponse(tokenStore, formId, shown);
  if (refusal) {
    return explainClosedForm(
      new EndatixApi(await getSession()),
      { formId },
      refusal,
    );
  }

  const tokenResult = tokenStore.getToken(formId);
  if (Result.isSuccess(tokenResult)) {
    return updateExistingSubmissionViaToken(
      formId,
      tokenResult.value,
      submissionData,
      tokenStore,
      { shown: shown ?? undefined },
    );
  }

  return createSubmission(formId, submissionData, tokenStore);
}

/**
 * Updates an existing submission via a token.
 * @param formId - The ID of the form.
 * @param token - The token.
 * @param submissionData - The submission data.
 * @param tokenStore - The token store.
 * @param fromCookie - Set when the token is the cookie's, which then follows the save.
 * @returns The submission operation result.
 */
async function updateExistingSubmissionViaToken(
  formId: string,
  token: string,
  submissionData: SubmissionData,
  tokenStore: FormTokenCookieStore,
  fromCookie?: { shown?: ShownResponse },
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
    // The person decides what happens to a response on screen; only a page without one starts another.
    const recoverable =
      fromCookie &&
      !fromCookie.shown &&
      updateResult.error.errorCode === ERROR_CODE.SUBMISSION_TOKEN_INVALID;
    if (recoverable) {
      return recoverWithNewSubmission({ formId, submissionData, tokenStore });
    }

    const explained = await explainClosedForm<SubmissionOperation>(
      endatix,
      { formId, token },
      updateResult,
    );
    return logApiError(
      ApiResult.isError(explained) ? withRespondentCopy(explained) : explained,
      { formId },
    );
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
    Boolean(fromCookie),
    resumeToken,
  );

  const saved = toSubmissionOperation(updateResult.data);
  return ApiResult.success(fromCookie ? { ...saved, isKept: true } : saved);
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

/** A page that shows no response yet starts one when the cookie still holds an expired one. */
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
    await explainClosedForm(
      endatix,
      { formId },
      await endatix.submissions.public.create(formId, submissionData),
    ),
  );
}
