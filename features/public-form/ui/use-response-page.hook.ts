import { useCallback, useEffect, useMemo, useState } from "react";
import {
  shownResponseOf,
  stateAfterSave,
  type ResponseEnd,
  type ResponsePage,
} from "@/features/public-form/application/response-end";
import {
  heldResponseLoaded,
  loadHeldResponse,
} from "@/features/public-form/application/load-held-response";
import { submissionQueue } from "@/features/public-form/application/submission-queue";
import type { SubmissionOperation } from "@/features/public-form/application/submit-form-operation";
import type { Submission } from "@/lib/endatix-api";
import type { FormRuntimeContextValue } from "@/lib/form-runtime/form-runtime.context";

export type EndedResponse = { end: ResponseEnd; hasUnsavedAnswers: boolean };

type ResponsePageOptions = {
  formRuntime: FormRuntimeContextValue;
  /** A link's or a test's token that the saves go with instead of the cookie's. */
  runtimeToken?: string;
  submission?: Submission;
};

/** The response this page shows, and whether it can still be continued. */
export function useResponsePage({
  formRuntime,
  runtimeToken,
  submission,
}: ResponsePageOptions) {
  const { stateRef, updateState } = formRuntime;
  const [ended, setEnded] = useState<EndedResponse>();
  const [isReloading, setIsReloading] = useState(false);
  // A link's page keeps its own message: loading it again would open the same ended response.
  const isLinkPage = Boolean(runtimeToken || submission?.personalization);

  const getShown = useCallback(
    () => shownResponseOf(stateRef.current, runtimeToken),
    [stateRef, runtimeToken],
  );
  const onSaved = useCallback(
    (saved: Pick<SubmissionOperation, "submissionId" | "isKept">) => {
      const { formId, submissionId } = stateRef.current;
      const isAnother = !submissionId && saved.isKept === true;
      if (isAnother && loadHeldResponse(formId)) {
        submissionQueue.clear();
        setIsReloading(true);
        return;
      }

      updateState(stateAfterSave(stateRef.current, saved));
    },
    [stateRef, updateState],
  );
  useEffect(() => {
    if (submission) heldResponseLoaded(stateRef.current.formId);
  }, [submission, stateRef]);
  const onEnded = useCallback(
    (end: ResponseEnd, hasUnsavedAnswers: boolean) =>
      setEnded((first) => ({
        end: first?.end ?? end,
        hasUnsavedAnswers: hasUnsavedAnswers || !!first?.hasUnsavedAnswers,
      })),
    [],
  );

  const page: ResponsePage = useMemo(
    () => ({
      getShown,
      onSaved,
      onEnded: isLinkPage ? undefined : onEnded,
    }),
    [getShown, onSaved, onEnded, isLinkPage],
  );
  return { page, ended, isReloading };
}
