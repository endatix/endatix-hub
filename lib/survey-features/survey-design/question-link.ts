import type { Question } from "survey-core";
import type { SurveyCreatorModel } from "survey-creator-core";
import { SURVEY_CREATOR_BUILT_IN_TAB } from "@/lib/survey-js";

/** Shows the question at an address of the survey; `undefined` when the canvas does not have it. */
export type QuestionLinks = (address: string) => (() => void) | undefined;

/** Pages and panels down to a question; one inside a dynamic panel cannot be selected by its name. */
const ON_CANVAS =
  /^(?:\/pages\/[^/]+)?(?:\/elements\/[^/]+)*\/elements\/name:([^/]+)$/;

function nameAt(address: string): string | undefined {
  return ON_CANVAS.exec(address)?.[1]
    .replaceAll("~1", "/")
    .replaceAll("~0", "~");
}

/** The questions by name, without the names that more than one has. */
function questionsByName({ survey }: SurveyCreatorModel) {
  const byName = new Map<string, Question | undefined>();
  for (const question of survey.getAllQuestions())
    byName.set(question.name, byName.has(question.name) ? undefined : question);
  return byName;
}

function show(creator: SurveyCreatorModel, name: string) {
  const { designer } = SURVEY_CREATOR_BUILT_IN_TAB;
  creator.activeTab = designer;
  // The JSON tab stays open on text it cannot use, and the Creator can then have other questions.
  const question = questionsByName(creator).get(name);
  if (creator.activeTab !== designer || !question) return;
  creator.selectElement(question, undefined, false);
  // On its own: selecting the question that is already selected does not scroll to it.
  creator.focusElement(question, true);
}

/** The links to the questions that the canvas has now. */
export function questionLinks(creator: SurveyCreatorModel): QuestionLinks {
  const byName = questionsByName(creator);
  return (address) => {
    const name = nameAt(address);
    if (name === undefined || !byName.get(name)) return undefined;
    return () => show(creator, name);
  };
}
