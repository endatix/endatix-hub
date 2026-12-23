import { useCallback, useMemo, useState } from "react";
import {
  shownResponseOf,
  stateAfterSave,
  type ResponseEnd,
  type ResponsePage,
} from "@/features/public-form/application/response-end";
import type { SubmissionOperation } from "@/features/public-form/application/submit-form-operation";
import type { FormRuntimeContextValue } from "@/lib/form-runtime/form-runtime.context";

export type EndedResponse = { end: ResponseEnd; hasUnsavedAnswers: boolean };

type ResponsePageOptions = {
  formRuntime: FormRuntimeContextValue;
  writeToken?: string;
  /** A personalized link keeps its own message, so the page never ends its response. */
  isPersonalized: boolean;
};

/** The response this page shows, and whether it can still be continued. */
export function useResponsePage({
  formRuntime,
  writeToken,
  isPersonalized,
}: ResponsePageOptions) {
  const { stateRef, updateState } = formRuntime;
  const [ended, setEnded] = useState<EndedResponse>();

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
