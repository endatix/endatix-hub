import { postSubmissionOperation } from "./submit-public-form";
import type { ShownResponse } from "./shown-response";
import type { SubmissionOperationResult } from "./submit-form-operation";

/**
 * Tells the hub that the respondent opened the form (POST /submissions/open), so the
 * submission's time starts now. Called from the browser once the survey shows: a link preview
 * that never runs scripts creates nothing.
 * @param formId - The ID of the form.
 * @param urlToken - The URL or personal link token the page was opened with.
 * @param shown - The response the page shows, when it has one.
 * @param signal - Ends the wait for an answer.
 * @returns The opened submission.
 */
export function openPublicForm(
  formId: string,
  urlToken?: string,
  shown?: ShownResponse,
  signal?: AbortSignal,
): Promise<SubmissionOperationResult> {
  return postSubmissionOperation(
    `/api/public/v0/forms/${encodeURIComponent(formId)}/submissions/open`,
    { urlToken, shown },
    {
      network: "Network error while opening the form.",
      parse: "Failed to parse the open response.",
    },
    signal,
  );
}
