import type { Question, SurveyModel } from "survey-core";
import { getDataListIdFromQuestion } from "../infrastructure/data-list-survey-integration";

/** Maps each bound data-list id to the names of the questions bound to it, in survey order. */
export function groupBoundQuestionNamesFromQuestions(
  questions: readonly Question[],
): Map<string, string[]> {
  const namesById = new Map<string, string[]>();
  for (const question of questions) {
    const dataListId = getDataListIdFromQuestion(question);
    if (!dataListId) {
      continue;
    }

    const names = namesById.get(dataListId) ?? [];
    names.push(question.name);
    namesById.set(dataListId, names);
  }

  return namesById;
}

export function groupBoundQuestionNames(
  survey: Pick<SurveyModel, "getAllQuestions"> | null | undefined,
): Map<string, string[]> {
  if (!survey) {
    return new Map();
  }

  return groupBoundQuestionNamesFromQuestions(
    survey.getAllQuestions(false, true, true),
  );
}
