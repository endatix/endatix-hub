import type { ResponsePage } from "@/features/public-form/application/response-end";
import type { SubmissionOperationResult } from "@/features/public-form/application/submit-form-operation";
import { submitPublicForm } from "@/features/public-form/application/submit-public-form";
import { getReCaptchaToken } from "@/features/recaptcha/infrastructure/recaptcha-client";
import { recaptchaConfig } from "@/features/recaptcha/recaptcha-config";
import type { SubmissionData } from "@/features/submissions/types";
import { ApiResult, type ApiError } from "@/lib/endatix-api";
import { ERROR_CODE } from "@/lib/endatix-api/shared/error-codes";
import type { SurveyModel } from "survey-core";
import { respondentString } from "./respondent-strings";

/** The banner for a failed save the API gave no message for. */
export const SUBMIT_FAILURE_MESSAGE =
  "Failed to submit form. Please try again and contact us if the problem persists.";

/** The title over a failed save. A closed form is no error: the answers wait until it is open. */
export const saveErrorTitle = ({ errorCode }: ApiError["error"]) =>
  errorCode === ERROR_CODE.FORM_UNAVAILABLE
    ? "hubNotSubmittedTitle"
    : "savingDataError";

/** The banner for a failed save. When the form closed meanwhile, it also says that nothing is lost. */
export function saveErrorText(
  survey: SurveyModel,
  { errorCode, message }: ApiError["error"],
): string {
  const text = message ?? SUBMIT_FAILURE_MESSAGE;
  return errorCode === ERROR_CODE.FORM_UNAVAILABLE
    ? `${text} ${respondentString(survey, "hubAnswersKept")}`
    : text;
}

export type CompletionSave = {
  formId: string;
  submissionData: SubmissionData;
  runtimeToken: string | undefined;
  needsReCaptcha: boolean;
  /** What the respondent reads when no token came. */
  securityCheckMessage: string;
  waitForInFlightPartial: () => Promise<void>;
  getShown: ResponsePage["getShown"];
};

/** Fetches a token when the form needs one, then saves the completion; a throw on the way is a failed save. */
export async function saveCompletion(
  save: CompletionSave,
): Promise<SubmissionOperationResult> {
  try {
    await attachReCaptchaToken(save);
  } catch (error) {
    // No token came (blocked script, refused key, timeout): nothing was sent.
    return failedBeforeSave(save.securityCheckMessage, error);
  }

  try {
    return await submitAfterPartials(save);
  } catch (error) {
    return failedBeforeSave(SUBMIT_FAILURE_MESSAGE, error);
  }
}

async function submitAfterPartials(
  save: CompletionSave,
): Promise<SubmissionOperationResult> {
  await save.waitForInFlightPartial();
  return submitPublicForm(
    save.formId,
    save.submissionData,
    save.runtimeToken,
    save.getShown(),
  );
}

/** A failure before the save reached the API: the failure state and a retry, with `unknown_error` for embeds. */
function failedBeforeSave(
  message: string,
  error: unknown,
): SubmissionOperationResult {
  return ApiResult.unknownError(message, {
    details: error instanceof Error ? error.message : String(error),
  });
}

async function attachReCaptchaToken(save: CompletionSave): Promise<void> {
  if (save.needsReCaptcha) {
    save.submissionData.reCaptchaToken = await getReCaptchaToken(
      recaptchaConfig.ACTIONS.SUBMIT_FORM,
    );
  }
}

export function toFormErrorMessage(error: ApiError["error"]) {
  return {
    success: false as const,
    error: {
      type: error.type,
      code: error.errorCode,
      message: error.message,
    },
  };
}
