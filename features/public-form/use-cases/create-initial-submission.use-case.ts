import { ApiResult, SubmissionData } from "@/lib/endatix-api";
import {
  SubmissionOperation,
  submitFormOperation,
} from "../application/submit-form-operation";
import { respondentTokenStore } from "../infrastructure/respondent-token-store.server";

export const createInitialSubmissionUseCase = async (
  formId: string,
  formLang: string | null,
  reasonCreated: string,
): Promise<ApiResult<SubmissionOperation>> => {
  if (!formId) {
    return ApiResult.validationError("Form ID is required");
  }

  if (!reasonCreated) {
    return ApiResult.validationError("Reason created is required");
  }

  const submissionData: SubmissionData = {
    isComplete: false,
    jsonData: JSON.stringify({}),
    metadata: JSON.stringify({
      reasonCreated: reasonCreated,
      ...(formLang ? { language: formLang } : {}),
    }),
  };
  const tokenStore = await respondentTokenStore(formId);
  const initialSubmissionResult = await submitFormOperation(
    formId,
    submissionData,
    tokenStore,
    undefined,
    null,
  );

  return initialSubmissionResult;
};
