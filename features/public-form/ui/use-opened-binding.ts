import { useEffect, useRef, useState } from "react";
import { reloadPage } from "@/lib/utils/reload-page";
import { useRecordOpen } from "../application/submission-queue";
import type { SubmissionOperation } from "../application/submit-form-operation";
import type { Submission } from "@/lib/endatix-api";

interface RenderedSurvey {
  partitionedCookie?:boolean;
  formId: string;
  definitionId: string;
  submission?: Submission;
  urlToken: string | undefined;
  isReady:boolean;
}

/** A mismatch reloads through the server's token-bound lookup, for both share and embed. */
export function useOpenedBinding(rendered:RenderedSurvey, accept:(id:string)=>void) {
  const [state,setState] = useState<"opening"|"bound"|"failed">("opening");
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  function onOpened(opened:SubmissionOperation) {
    if (!mounted.current) return;
    if (!opened.formDefinitionId || !opened.submissionId) return setState("failed");
    if (changedSinceRender(rendered,opened))
      return reloadPage();
    accept(opened.submissionId);
    setState("bound");
  }
  useRecordOpen({...rendered,onOpened,onFailure:()=>{if (mounted.current) setState("failed");}});
  return state;
}

function changedSinceRender(rendered:RenderedSurvey, opened:SubmissionOperation) {
  if (opened.formDefinitionId !== rendered.definitionId) return true;
  const initial = rendered.submission;
  if (!initial) return opened.resumed === true;
  return initial.id !== opened.submissionId || initial.jsonData !== opened.savedAnswers ||
    initial.metadata !== opened.savedMetadata || (initial.currentPage ?? 0) !== (opened.savedPage ?? 0);
}
