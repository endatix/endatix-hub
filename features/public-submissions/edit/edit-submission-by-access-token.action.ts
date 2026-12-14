"use server";

import { ERROR_CODE } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import {
  EDIT_LINK_SAVE_FAILED_MESSAGE,
  editSubmissionByAccessTokenUseCase,
  type EditedSubmission,
  type EditSubmissionChanges,
} from "./edit-submission-by-access-token.use-case";

/**
 * Saves a respondent's changes made through an edit link (`/edit/{formId}?token=`).
 * Runs on the server, where the Endatix API URL is configured. Anyone can call it,
 * so only the answers are forwarded, whatever else the caller sends.
 */
export async function editSubmissionByAccessTokenAction(
  formId: string,
  token: string,
  changes: EditSubmissionChanges,
): Promise<Result<EditedSubmission>> {
  const jsonData: unknown = changes?.jsonData;
  if (typeof jsonData !== "string") {
    return Result.error(
      EDIT_LINK_SAVE_FAILED_MESSAGE,
      undefined,
      ERROR_CODE.VALIDATION_ERROR,
    );
  }
  return editSubmissionByAccessTokenUseCase(formId, token, { jsonData });
}
