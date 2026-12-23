import { useCallback } from "react";

import { submissionQueue } from "./submission-queue";
import type { ResponsePage } from "../response-end";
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
    clearQueue,
    waitForInFlightPartial,
  };
}
