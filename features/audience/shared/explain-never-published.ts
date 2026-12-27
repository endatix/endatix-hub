import { isNeverPublished } from "@/lib/forms/is-never-published";
import type { EndatixApi } from "@/lib/endatix-api/endatix-api";
import { ApiErrorType, ApiResult } from "@/lib/endatix-api/shared/api-result";

const PUBLISH_FIRST =
  "This form is not published yet. Publish it first, then you can test it.";

/**
 * The API answers a test on a form nobody has published with "not found". This reads the form
 * after such an answer, so the reader is told what to do. Any other answer comes back as it is.
 */
export async function explainNeverPublished<T>(
  api: Pick<EndatixApi, "forms">,
  formId: string,
  answer: ApiResult<T>,
): Promise<ApiResult<T>> {
  if (ApiResult.isSuccess(answer)) return answer;
  if (answer.error.type !== ApiErrorType.NotFoundError) return answer;
  const form = await api.forms.get(formId);
  // A form that is off refuses a test whether or not it was published.
  const isRefusedForThat =
    ApiResult.isSuccess(form) &&
    form.data.isEnabled &&
    isNeverPublished(form.data);
  return isRefusedForThat ? ApiResult.validationError(PUBLISH_FIRST) : answer;
}
