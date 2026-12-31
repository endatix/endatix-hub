"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Result } from "@/lib/result";
import { sameSurvey } from "@/lib/survey-features/draft-autosave/same-survey";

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
  const held = useRef<object>(undefined);
  // While the author is asked about the survey on screen, or reads its changes, an answer waits.
  const isHeld = useRef(false);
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
      if (isHeld.current) {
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
    [readSurvey, onUse],
  );
  const onCanAnswer = useCallback(
    (canAnswer: boolean) => {
      isHeld.current = !canAnswer;
      if (!canAnswer) return;
      const answer = held.current;
      held.current = undefined;
      if (answer) onAnswer(answer);
    },
    [onAnswer],
  );

  const keepEdits = useCallback(() => setWaiting(undefined), []);
  const replaceEdits = useCallback(() => {
    setWaiting(undefined);
    if (waiting) onUse(waiting);
  }, [waiting, onUse]);

  return {
    readDefinition,
    onAnswer,
    onCanAnswer,
    dialog: {
      isOpen: waiting !== undefined,
      onKeepEdits: keepEdits,
      onReplaceEdits: replaceEdits,
    },
  };
}

/**
 * Holds the assistant's answer while `canAnswer` is false. A child delivers one in an effect, which
 * runs before its parent's: the hold is set as a layout effect, or an answer in that commit slips by.
 */
export function useAnswerHold(
  onCanAnswer: (canAnswer: boolean) => void,
  canAnswer: boolean,
) {
  useLayoutEffect(() => {
    if (!canAnswer) onCanAnswer(false);
  }, [canAnswer, onCanAnswer]);
  useEffect(() => {
    if (canAnswer) onCanAnswer(true);
  }, [canAnswer, onCanAnswer]);
}
