import { useCallback } from "react";

import { submissionQueue } from "./submission-queue";
import type { SubmissionOperation } from "../submit-form-operation";
import { SubmissionData } from "@/features/submissions/types";

export function useSubmissionQueue(
  formId: string,
  urlToken?: string,
  onSaved?: (saved: SubmissionOperation) => void,
) {
  const enqueueSubmission = useCallback(
    (data: SubmissionData) => {
      submissionQueue.enqueue({ formId, data, urlToken, onSaved });
    },
    [formId, urlToken, onSaved],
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
