"use server";

import { Result } from "@/lib/result";
import {
  editSubmissionByAccessTokenUseCase,
  type EditedSubmission,
  type EditSubmissionChanges,
} from "./edit-submission-by-access-token.use-case";

/**
 * Saves a respondent's changes made through an edit link (`/edit/{formId}?token=`).
 * Runs on the server, where the Endatix API URL is configured.
 */
export async function editSubmissionByAccessTokenAction(
  formId: string,
  token: string,
  changes: EditSubmissionChanges,
): Promise<Result<EditedSubmission>> {
  return editSubmissionByAccessTokenUseCase(formId, token, changes);
}
