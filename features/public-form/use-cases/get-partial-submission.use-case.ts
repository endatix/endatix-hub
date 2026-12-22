import { auth } from "@/auth";
import { ApiResult, EndatixApi, Submission } from "@/lib/endatix-api";
import { FormTokenCookieStore } from "../infrastructure/cookie-store";
import { Result } from "@/lib/result";

export type PartialSubmissionResult = ApiResult<Submission>;

export type GetPartialSubmissionQuery = {
  formId: string;
  tokenStore: FormTokenCookieStore;
  urlToken?: string;
};

/**
 * The submission a token resumes, read with the request's `auth()` credential: a private form's
 * definition comes back only to a signed-in respondent.
 */
export const getPartialSubmissionUseCase = async ({
  formId,
  tokenStore,
  urlToken,
}: GetPartialSubmissionQuery): Promise<PartialSubmissionResult> => {
  if (!formId) {
    return ApiResult.validationError("Form ID is required");
  }

  if (!tokenStore) {
    return ApiResult.validationError("Token store is required");
  }

  // Use URL token if provided, otherwise get from cookie store
  let token: string;
  if (urlToken) {
    token = urlToken;
  } else {
    const tokenResult = tokenStore.getToken(formId);
    if (Result.isError(tokenResult)) {
      return ApiResult.validationError(tokenResult.message);
    }
    token = tokenResult.value;
  }

  const session = await auth();
  const endatixApi = new EndatixApi(session?.accessToken);
  const submissionResult = await endatixApi.submissions.public.getByToken(
    formId,
    token,
  );

  return submissionResult;
};
