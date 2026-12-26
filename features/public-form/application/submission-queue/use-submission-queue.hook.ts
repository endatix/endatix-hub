import { useCallback } from "react";

import { submissionQueue } from "./submission-queue";
import type { ResponsePage } from "../response-end";
import type { SubmissionOperationResult } from "../submit-form-operation";
import { SubmissionData } from "@/features/submissions/types";

export function useSubmissionQueue(
  formId: string,
  urlToken?: string,
  page?: ResponsePage,
) {
  const enqueueSubmission = useCallback(
    (data: SubmissionData) => {
      submissionQueue.enqueue({ formId, data, urlToken, page });
    },
    [formId, urlToken, page],
  );

  const sendSubmit = useCallback(
    (data: SubmissionData, send: () => Promise<SubmissionOperationResult>) =>
      submissionQueue.submit(formId, data, send),
    [formId],
  );

  const clearQueue = useCallback(() => {
    submissionQueue.clear();
  }, []);

  const waitForInFlightPartial = useCallback(async () => {
    if (submissionQueue.processing) {
      await submissionQueue.waitWhileProcessing();
    }
  }, []);

  return {
    enqueueSubmission,
    sendSubmit,
    clearQueue,
    waitForInFlightPartial,
  };
}
