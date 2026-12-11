import { TelemetryLogger } from "@/features/telemetry";
import { SubmissionData } from "@/features/submissions/types";
import { EndatixApi, ERROR_CODE, type Submission } from "@/lib/endatix-api";
import { Result, toResult } from "@/lib/result";
import { getSubmissionLinkFailureKind } from "@/features/public-submissions/submission-link-failure-kind";

export type EditSubmissionChanges = SubmissionData;
export type EditedSubmission = { submissionId: string };

export const EDIT_LINK_EXPIRED_MESSAGE =
  "Your access link has expired. Please request a new one.";
export const EDIT_LINK_SAVE_FAILED_MESSAGE = "Failed to save changes";

const LOGGER_NAME = "public-submissions.updateByAccessToken";

const toEditedSubmission = {
  fallbackMessage: EDIT_LINK_SAVE_FAILED_MESSAGE,
  logMessage: "Failed to update submission by access token",
  loggerName: LOGGER_NAME,
  mapData: (submission: Submission) => ({ submissionId: submission.id }),
};

/**
 * Saves changes through an edit link. A failure's message is the respondent-facing copy:
 * a refused token asks for a new link, anything else may be retried.
 */
export const editSubmissionByAccessTokenUseCase = async (
  formId: string,
  token: string,
  changes: EditSubmissionChanges,
): Promise<Result<EditedSubmission>> => {
  try {
    const endatixApi = new EndatixApi();
    const updated = await endatixApi.submissions.public.updateByAccessToken(
      formId,
      token,
      changes,
    );
    return withRespondentMessage(toResult(updated, toEditedSubmission));
  } catch (error) {
    return thrownFailure(error);
  }
};

function withRespondentMessage(
  result: Result<EditedSubmission>,
): Result<EditedSubmission> {
  if (Result.isSuccess(result)) {
    return result;
  }
  const refused = getSubmissionLinkFailureKind(result) === "expired";
  // A fresh error: the API's details and support fields stay on the server.
  return Result.error(
    refused ? EDIT_LINK_EXPIRED_MESSAGE : EDIT_LINK_SAVE_FAILED_MESSAGE,
    undefined,
    result.errorCode,
  );
}

function thrownFailure(error: unknown): Result<EditedSubmission> {
  TelemetryLogger.error("Edit link save threw", error, {}, LOGGER_NAME);
  return Result.error(
    EDIT_LINK_SAVE_FAILED_MESSAGE,
    undefined,
    ERROR_CODE.UNKNOWN_ERROR,
  );
}
