import { useCallback, useMemo, useState } from "react";
import {
  shownResponseOf,
  stateAfterSave,
  type ResponseEnd,
  type ResponsePage,
} from "@/features/public-form/application/response-end";
import type { SubmissionOperation } from "@/features/public-form/application/submit-form-operation";
import type { Submission } from "@/lib/endatix-api";
import type { FormRuntimeContextValue } from "@/lib/form-runtime/form-runtime.context";

export type EndedResponse = { end: ResponseEnd; hasUnsavedAnswers: boolean };

type ResponsePageOptions = {
  formRuntime: FormRuntimeContextValue;
  writeToken?: string;
  submission?: Submission;
};

/** The response this page shows, and whether it can still be continued. */
export function useResponsePage({
  formRuntime,
  writeToken,
  submission,
}: ResponsePageOptions) {
  const { stateRef, updateState } = formRuntime;
  const [ended, setEnded] = useState<EndedResponse>();
  // A personalized link keeps its own message.
  const isPersonalized = Boolean(submission?.personalization);

  const getShown = useCallback(
    () => shownResponseOf(stateRef.current, writeToken),
    [stateRef, writeToken],
  );
  const onSaved = useCallback(
    (saved: Pick<SubmissionOperation, "submissionId" | "isKept">) =>
      updateState(stateAfterSave(stateRef.current, saved)),
    [stateRef, updateState],
  );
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
      onEnded: isPersonalized ? undefined : onEnded,
    }),
    [getShown, onSaved, onEnded, isPersonalized],
  );
  return { page, ended };
}
