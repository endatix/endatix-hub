import type { SurveyCreatorModel } from "survey-creator-core";
import type { SpecializedSurveyQuestion } from "@/lib/questions";
import type { SpecializedSurveyQuestionType } from "@/lib/questions/infrastructure/specialized-survey-question";
import { jsonTabModel } from "@/lib/survey-features/json-editor/use-json-editor.hook";
import { definitionSource } from "@/lib/survey-features/survey-design/definition-source";
import { recordCustomQuestionsLoad } from "@/lib/survey-features/survey-design/missing-question-types";
import { reloadDefinition } from "@/lib/survey-features/survey-design/ui";
import { loadBuiltInCustomQuestionClasses } from "./survey-creator-custom-questions";

/** A Creator builds its toolbox once, so types registered later are added by hand. */
function addToToolbox(
  creator: SurveyCreatorModel,
  questionClasses: readonly SpecializedSurveyQuestionType[],
) {
  for (const QuestionClass of questionClasses) {
    const Question =
      QuestionClass as unknown as new () => SpecializedSurveyQuestion;
    const { name, title, iconName } = new Question().customQuestionConfig;
    if (creator.toolbox.getItemByName(name)) continue;
    creator.toolbox.addItem({
      name,
      title,
      iconName: iconName ?? "",
      json: { type: name, name },
      category: "",
    });
  }
}

type Retry = {
  creator: SurveyCreatorModel | null;
  onLoaded: (questionClasses: SpecializedSurveyQuestionType[]) => void;
  /** Puts the survey on the canvas again, when something else than the canvas holds it. */
  reshow?: () => void;
};

/** The open JSON tab may have refused its text for them. It checks a text once and keeps the answer. */
function recheckJsonTab(creator: SurveyCreatorModel) {
  const tab = jsonTabModel(creator);
  if (!tab) return;
  (tab as unknown as { lastTextWorker?: object }).lastTextWorker = undefined;
  tab.processErrors(tab.text);
}

/**
 * Loads the custom questions again, and brings back what the canvas left out without them.
 * Answers whether they loaded.
 */
export function useRetryCustomQuestions({ creator, onLoaded, reshow }: Retry) {
  return async () => {
    const questionClasses = await loadBuiltInCustomQuestionClasses();
    if (!questionClasses || !creator) return false;

    recordCustomQuestionsLoad(creator, questionClasses);
    addToToolbox(creator, questionClasses);
    onLoaded(questionClasses);
    recheckJsonTab(creator);
    if (!definitionSource(creator)?.missingTypes.length) return true;

    if (reshow) reshow();
    else reloadDefinition(creator);
    return true;
  };
}
