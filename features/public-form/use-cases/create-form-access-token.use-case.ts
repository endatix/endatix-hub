import { readResponseToken } from "@/features/form-access/server";
import { ApiErrorType, ApiResult } from "@/lib/endatix-api/shared/api-result";
import { EndatixApi } from "@/lib/endatix-api/endatix-api";
import type {
  CreateFormAccessTokenRequest,
  FormAccessTokenResponse,
} from "@/lib/endatix-api/forms/types";

type CreateFormAccessTokenQuery = {
  formId: string;
  /** What the browser sent: a share link's token, or nothing. */
  request: CreateFormAccessTokenRequest;
  hubAccessToken?: string;
};

const REFUSED: ReadonlySet<ApiErrorType> = new Set([
  ApiErrorType.ValidationError,
  ApiErrorType.AuthError,
  ApiErrorType.ForbiddenError,
  ApiErrorType.NotFoundError,
]);

/**
 * The form access token a page searches its lists with. The respondent's own response goes with the
 * request, so the lists of the version they started count too. A response the API refuses (it ended
 * or expired) leaves the live version's lists.
 */
export async function createFormAccessTokenUseCase({
  formId,
  request,
  hubAccessToken,
}: CreateFormAccessTokenQuery): Promise<ApiResult<FormAccessTokenResponse>> {
  const { forms } = new EndatixApi(hubAccessToken);
  const ownResponse = request.token
    ? undefined
    : await readResponseToken(formId);
  if (ownResponse) {
    const result = await forms.createFormAccessToken(formId, ownResponse);
    if (ApiResult.isSuccess(result) || !REFUSED.has(result.error.type)) {
      return result;
    }
  }
  return forms.createFormAccessToken(formId, request);
}
