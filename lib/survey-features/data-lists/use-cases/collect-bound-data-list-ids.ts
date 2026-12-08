import type { Question, SurveyModel } from "survey-core";
import { getDataListIdFromQuestion } from "../infrastructure/data-list-survey-integration";

export function collectBoundDataListIdsFromQuestions(
  questions: readonly Question[],
): string[] {
  return [...groupBoundQuestionTitlesFromQuestions(questions).keys()];
}

/** Maps each bound data-list id to the titles of the questions bound to it, in survey order. */
export function groupBoundQuestionTitlesFromQuestions(
  questions: readonly Question[],
): Map<string, string[]> {
  const titlesById = new Map<string, string[]>();
  for (const question of questions) {
    const dataListId = getDataListIdFromQuestion(question);
    if (!dataListId) {
      continue;
    }

    const titles = titlesById.get(dataListId) ?? [];
    titles.push(question.title || question.name);
    titlesById.set(dataListId, titles);
  }

  return titlesById;
}

export function groupBoundQuestionTitles(
  survey: Pick<SurveyModel, "getAllQuestions"> | null | undefined,
): Map<string, string[]> {
  if (!survey) {
    return new Map();
  }

  return groupBoundQuestionTitlesFromQuestions(
    survey.getAllQuestions(false, true, true),
  );
}
