import type { SubmissionOperationResult } from "@/features/public-form/application/submit-form-operation";
import type { SubmissionTarget } from "@/features/public-form/application/submission-target";
import { submitPublicForm } from "@/features/public-form/application/submit-public-form";
import { getReCaptchaToken } from "@/features/recaptcha/infrastructure/recaptcha-client";
import { recaptchaConfig } from "@/features/recaptcha/recaptcha-config";
import type { SubmissionData } from "@/features/submissions/types";
import { ApiResult, type ApiError } from "@/lib/endatix-api";

/** The banner for a failed save the API gave no message for. */
export const SUBMIT_FAILURE_MESSAGE =
  "Failed to submit form. Please try again and contact us if the problem persists.";

export type CompletionSave = {
  formId: string;
  submissionData: SubmissionData;
  /** The URL token, or the opened submission the respondent is bound to. */
  target: SubmissionTarget | undefined;
  needsReCaptcha: boolean;
  /** What the respondent reads when no token came. */
  securityCheckMessage: string;
  waitForInFlightPartial: () => Promise<void>;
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
  return submitPublicForm(save.formId, save.submissionData, save.target);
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
