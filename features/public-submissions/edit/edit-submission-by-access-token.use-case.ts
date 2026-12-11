import { SubmissionData } from "@/features/submissions/types";
import { EndatixApi } from "@/lib/endatix-api";
import { Result, toResult } from "@/lib/result";

export type EditedSubmission = { submissionId: string };

const SAVE_FAILED = "Failed to save changes";

export const editSubmissionByAccessTokenUseCase = async (
  formId: string,
  token: string,
  submissionData: SubmissionData,
): Promise<Result<EditedSubmission>> => {
  try {
    const endatixApi = new EndatixApi();
    return toResult(
      await endatixApi.submissions.public.updateByAccessToken(
        formId,
        token,
        submissionData,
      ),
      {
        fallbackMessage: SAVE_FAILED,
        logMessage: "Failed to update submission by access token",
        loggerName: "public-submissions.updateByAccessToken",
        mapData: (submission) => ({ submissionId: submission.id }),
      },
    );
  } catch {
    return Result.error(SAVE_FAILED);
  }
};
