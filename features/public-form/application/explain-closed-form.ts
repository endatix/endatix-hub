import type { EndatixApi } from "@/lib/endatix-api";
import {
  ApiErrorType,
  ApiResult,
  type ApiError,
} from "@/lib/endatix-api/shared/api-result";
import { ERROR_CODE } from "@/lib/endatix-api/shared/error-codes";
import { isAccessToken } from "@/lib/utils";

type RefusedCall = { formId: string; token?: string };

/**
 * The API answers a respondent's call on a closed form with "not found", or with "expired" when the
 * response expired too. This asks the access check after such an answer, so the person reads that the
 * form is closed: starting a new response would not help them. Any other answer comes back as it is.
 */
export async function explainClosedForm<T>(
  api: Pick<EndatixApi, "forms">,
  call: RefusedCall,
  answer: ApiResult<T>,
): Promise<ApiResult<T>> {
  if (!ApiResult.isError(answer)) return answer;
  if (!mayBeClosed(answer.error)) return answer;
  const closed = await readClosedForm(api, call);
  return closed ? withTitle(closed) : answer;
}

/** The API's own answer that the form is closed; nothing when it is open, or the caller may not know. */
export async function readClosedForm(
  api: Pick<EndatixApi, "forms">,
  { formId, token }: RefusedCall,
): Promise<ApiError | undefined> {
  const access = await api.forms.getPublicFormAccess(
    formId,
    token && isAccessToken(token) ? { token, tokenType: "AccessToken" } : {},
  );
  return ApiResult.isError(access) &&
    access.error.errorCode === ERROR_CODE.FORM_UNAVAILABLE
    ? access
    : undefined;
}

const mayBeClosed = ({ type, errorCode }: ApiError["error"]): boolean =>
  type === ApiErrorType.NotFoundError ||
  errorCode === ERROR_CODE.SUBMISSION_TOKEN_INVALID;

/** One line for the banner: "This survey is closed. It is not taking responses at the moment." */
function withTitle(refusal: ApiError): ApiError {
  const { message, details } = refusal.error;
  const title = details?.problemTitle;
  if (!title || title === message) return refusal;
  return {
    ...refusal,
    error: { ...refusal.error, message: `${title}. ${message}` },
  };
}
