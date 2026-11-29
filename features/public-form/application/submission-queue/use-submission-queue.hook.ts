import { useCallback } from "react";

import { submissionQueue } from "./submission-queue";
import { SubmissionData } from "@/features/submissions/types";

interface QueueTarget {urlToken?:string; openedSubmissionId?:string; partitionedCookie?:boolean}

export function useSubmissionQueue(formId: string, {urlToken,openedSubmissionId,partitionedCookie}:QueueTarget = {}) {
  const enqueueSubmission = useCallback(
    (data: SubmissionData) => {
      submissionQueue.enqueue({ formId, data, urlToken, openedSubmissionId, partitionedCookie });
    },
    [formId, urlToken, openedSubmissionId, partitionedCookie],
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
