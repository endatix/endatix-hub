"use client";

import { TelemetryLogger } from "@/features/telemetry";
import { getCustomQuestionsAction } from "@/features/forms/application/actions/get-custom-questions.action";
import { initializeCustomQuestions } from "@/lib/questions/infrastructure/specialized-survey-question";
import { Result } from "@/lib/result";
import type { SurveyCreator } from "survey-creator-react";

type QuestionClassWithCustomize = {
  customizeEditor: (creator: SurveyCreator) => void;
};

/**
 * Registers custom question classes on an existing Survey Creator instance.
 */
export function customizeQuestionClassesOnCreator(
  creator: SurveyCreator | null,
  questionClasses: readonly QuestionClassWithCustomize[],
): void {
  if (!creator) {
    return;
  }

  questionClasses.forEach((QuestionClass) => {
    QuestionClass.customizeEditor(creator);
  });
}

/** In case the server action itself gets no answer; the API request has its own, shorter limit. */
const ANSWER_WITHIN_MS = 20_000;

async function getCustomQuestionsInTime() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("The custom questions took too long")),
      ANSWER_WITHIN_MS,
    );
  });
  try {
    return await Promise.race([getCustomQuestionsAction(), tooLate]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches custom question definitions from the API and builds SurveyJS question classes.
 *
 * @returns `null` when they could not be loaded, for any reason: the designer opens without them.
 */
export async function loadBuiltInCustomQuestionClasses(): Promise<ReturnType<
  typeof initializeCustomQuestions
> | null> {
  try {
    const result = await getCustomQuestionsInTime();
    if (!result || Result.isError(result)) {
      TelemetryLogger.warn("Custom questions could not be loaded", {
        reason: result?.message ?? "no answer",
      });
      return null;
    }
    return initializeCustomQuestions(result.value.map((q) => q.jsonData));
  } catch (error) {
    TelemetryLogger.error("Custom questions could not be loaded", error);
    return null;
  }
}
