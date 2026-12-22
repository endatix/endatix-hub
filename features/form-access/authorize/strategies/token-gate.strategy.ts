import { ApiResult, EndatixApi } from "@/lib/endatix-api";
import { optionalSubmissionAbsence } from "@/lib/endatix-api/submissions/optional-submission-absence";
import { Result } from "@/lib/result";
import {
  hasTokenPermission,
  isAccessToken,
  TokenPermission,
} from "@/lib/utils";
import { formAccessForbidden } from "../../http/form-access-result";
import {
  optionalPartialCookie,
  type FormStorageAccess,
  type FormStorageGateInput,
  type FormStorageTokenType,
} from "../../types";
import type { FormStorageGateRunContext } from "./gate-context";
import { definitionFields, withStartedDefinition } from "./load-active-definition";

/** The optional partial cookie names no submission; the runner decides what reads it falls back to. */
export const partialSubmissionMissing = Symbol("partialSubmissionMissing");

export type TokenGateOutcome =
  | Result<FormStorageAccess>
  | typeof partialSubmissionMissing;

function resolveTokenType(
  token: string,
  tokenType?: FormStorageTokenType,
): FormStorageTokenType {
  if (tokenType === "AccessToken" || tokenType === "SubmissionToken") {
    return tokenType;
  }
  return isAccessToken(token) ? "AccessToken" : "SubmissionToken";
}

function submissionIdMismatchMessage(tokenType: FormStorageTokenType): string {
  return tokenType === "AccessToken"
    ? "submissionId does not match access token"
    : "submissionId does not match submission token";
}

function assertGateSubmissionMatches(
  gate: FormStorageGateInput,
  submissionId: string,
  tokenType: FormStorageTokenType,
): Result<FormStorageAccess> | null {
  if (gate.submissionId && gate.submissionId !== submissionId) {
    return formAccessForbidden(submissionIdMismatchMessage(tokenType));
  }

  return null;
}

function mayChangeAccessTokenFiles(token: string, isComplete: boolean | undefined) {
  return hasTokenPermission(token, TokenPermission.Write) ||
    (hasTokenPermission(token, TokenPermission.Submit) && isComplete === false);
}

/**
 * Submission or access token (body or cookie). Returns {@link partialSubmissionMissing}
 * when an optional partial cookie names no submission.
 */
export async function tokenGateStrategy(
  context: FormStorageGateRunContext,
): Promise<TokenGateOutcome> {
  const { gate } = context;
  const token = gate.token!;
  const tokenType = resolveTokenType(token, gate.tokenType);
  const api = new EndatixApi();

  if (tokenType === "AccessToken") {
    const submissionResult = await api.submissions.public.getByAccessToken(
      gate.formId,
      token,
    );
    if (ApiResult.isError(submissionResult)) {
      return formAccessForbidden("Form access denied");
    }

    const submissionId = submissionResult.data.id;
    const mismatch = assertGateSubmissionMatches(
      gate,
      submissionId,
      tokenType,
    );
    if (mismatch !== null) {
      return mismatch;
    }

    const canMutateFiles = mayChangeAccessTokenFiles(token, submissionResult.data.isComplete);

    return Result.success({
      ...definitionFields(submissionResult.data.formDefinition),
      formId: gate.formId,
      submissionId,
      isPublicForm: false,
      canViewFiles: true,
      canUploadFiles: canMutateFiles,
      canDeleteFiles: canMutateFiles,
    });
  }

  const submissionResult = await api.submissions.public.getByToken(
    gate.formId,
    token,
  );
  if (ApiResult.isError(submissionResult)) {
    if (gate[optionalPartialCookie] && optionalSubmissionAbsence(submissionResult) === "missing") {
      return partialSubmissionMissing;
    }
    return formAccessForbidden("Form access denied");
  }

  const submissionId = submissionResult.data.id;
  const mismatch = assertGateSubmissionMatches(gate, submissionId, tokenType);
  if (mismatch !== null) {
    return mismatch;
  }

  const access = {
    formId: gate.formId,
    submissionId,
    isPublicForm: false,
    canViewFiles: true,
    canUploadFiles: true,
    canDeleteFiles: true,
  };
  return Result.success(
    await withStartedDefinition(
      context,
      access,
      submissionResult.data.formDefinition,
    ),
  );
}
