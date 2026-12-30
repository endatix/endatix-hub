import { EndatixApi } from "@/lib/endatix-api";
import type { PagedResponse } from "@/lib/endatix-api/shared/types";
import type { FormsListRequest } from "@/lib/endatix-api/forms/types";
import { Form } from "@/types";
import { Result, toResult, type ResultType } from "@/lib/result";
import type { Session } from "next-auth";
import { sendsLiveVersion } from "@/lib/forms/live-version";

export type FormsListResult = ResultType<PagedResponse<Form>>;

/**
 * Loads a forms page as `Result` so ProblemDetails support fields
 * (`traceId`, `statusCode`) survive to the UI. Do not throw into `error.tsx`.
 */
export async function getFormsListPromise(
  request: FormsListRequest,
  session: Session | null,
): Promise<FormsListResult> {
  const api = new EndatixApi(session?.accessToken);
  const apiResult = await api.forms.list(request);
  return toResult(apiResult, {
    fallbackMessage: "Failed to load forms.",
    logMessage: "Failed to load forms list.",
    loggerName: "forms.list",
  });
}

/** False only when a listed form shows that the API is too old: a failed or empty read says nothing. */
export async function listsPublishStates(
  formsPromise: Promise<FormsListResult>,
): Promise<boolean> {
  const list = await formsPromise;
  return Result.isError(list) || list.value.items.every(sendsLiveVersion);
}
