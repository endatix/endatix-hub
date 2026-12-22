"use client";

import { useCallback, useRef, useState } from "react";
import { Result } from "@/lib/result";
import { sameSurvey } from "../../edit-draft/same-survey";

type AssistantVersionOptions = {
  /** The survey on screen, with the JSON tab's text; an error while that text is invalid. */
  readSurvey: () => Result<object>;
  onUse: (survey: object) => void;
};

/**
 * What the assistant is asked about and what its answer may replace. An answer builds on the survey
 * that was sent, so one that finds a different survey on screen waits for the author's yes.
 */
export function useAssistantVersion({
  readSurvey,
  onUse,
}: AssistantVersionOptions) {
  const sent = useRef<string | undefined>(undefined);
  const [waiting, setWaiting] = useState<object>();

  /** The survey for a prompt; an error says why it cannot be sent now. */
  const readDefinition = useCallback((): Result<string> => {
    const survey = readSurvey();
    if (Result.isError(survey)) return survey;
    sent.current = JSON.stringify(survey.value);
    return Result.success(sent.current);
  }, [readSurvey]);

  const onAnswer = useCallback(
    (answer: object) => {
      const survey = readSurvey();
      const isUnchanged =
        sent.current !== undefined &&
        Result.isSuccess(survey) &&
        sameSurvey(sent.current, JSON.stringify(survey.value));
      sent.current = undefined;
      if (isUnchanged) onUse(answer);
      else setWaiting(answer);
    },
    [readSurvey, onUse],
  );

  const keepEdits = useCallback(() => setWaiting(undefined), []);
  const replaceEdits = useCallback(() => {
    setWaiting(undefined);
    if (waiting) onUse(waiting);
  }, [waiting, onUse]);

  return {
    readDefinition,
    onAnswer,
    dialog: {
      isOpen: waiting !== undefined,
      onKeepEdits: keepEdits,
      onReplaceEdits: replaceEdits,
    },
  };
}
