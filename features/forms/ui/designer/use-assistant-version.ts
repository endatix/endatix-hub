"use client";

import { useCallback, useRef, useState, type RefObject } from "react";
import { Result } from "@/lib/result";
import { sameSurvey } from "@/lib/survey-features/draft-autosave/same-survey";

type AssistantVersionOptions = {
  /** The survey on screen, with the JSON tab's text; an error while that text is invalid. */
  readSurvey: () => Result<object>;
  onUse: (survey: object) => void;
  /** While Publish or Discard asks about the survey on screen, an answer waits for `onDialogClosed`. */
  isDialogOpen: RefObject<boolean>;
};

/**
 * What the assistant is asked about and what its answer may replace. An answer builds on the survey
 * that was sent, so one that finds a different survey on screen waits for the author's yes.
 */
export function useAssistantVersion({
  readSurvey,
  onUse,
  isDialogOpen,
}: AssistantVersionOptions) {
  const sent = useRef<string | undefined>(undefined);
  const held = useRef<object>(undefined);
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
      if (isDialogOpen.current) {
        held.current = answer;
        return;
      }
      const survey = readSurvey();
      const isUnchanged =
        sent.current !== undefined &&
        Result.isSuccess(survey) &&
        sameSurvey(sent.current, JSON.stringify(survey.value));
      sent.current = undefined;
      if (isUnchanged) onUse(answer);
      else setWaiting(answer);
    },
    [readSurvey, onUse, isDialogOpen],
  );
  const onDialogClosed = useCallback(() => {
    const answer = held.current;
    held.current = undefined;
    if (answer) onAnswer(answer);
  }, [onAnswer]);

  const keepEdits = useCallback(() => setWaiting(undefined), []);
  const replaceEdits = useCallback(() => {
    setWaiting(undefined);
    if (waiting) onUse(waiting);
  }, [waiting, onUse]);

  return {
    readDefinition,
    onAnswer,
    onDialogClosed,
    dialog: {
      isOpen: waiting !== undefined,
      onKeepEdits: keepEdits,
      onReplaceEdits: replaceEdits,
    },
  };
}
