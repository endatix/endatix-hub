"use client";

import { useEffect, useRef } from "react";
import { toast } from "@/components/ui/toast";
import { useSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import { useDraftSession } from "./draft-session";

/**
 * The assistant on an autosaved form. The conversation's earlier result is not applied when the
 * designer opens: the draft may be newer. A reply is applied only to the document it was asked
 * about. Returns how to read that document for a prompt, or `undefined` without a draft.
 */
export function useDraftAssistant(result: object | undefined) {
  const session = useDraftSession();
  const { isJsonModified } = useSurveyDesigner();
  const handled = useRef(result);
  const asked = useRef<{ document: string; revision: number }>(undefined);

  useEffect(() => {
    if (!session || !result || result === handled.current) return;
    handled.current = result;
    if (Object.keys(result).length === 0) return;
    const proposal = JSON.stringify(result);
    const { document, revision } = asked.current ?? {};
    if (
      !isJsonModified &&
      session.controller.applyProposal(document, proposal, revision)
    ) {
      session.show(proposal);
      return;
    }
    toast.error(
      "The form changed while the assistant was working, so its answer was not applied. Ask again.",
    );
  }, [session, result, isJsonModified]);

  if (!session) return undefined;
  const { controller } = session;
  return () => {
    const { localDocument: document, revision } = controller;
    asked.current = { document, revision };
    return document;
  };
}
