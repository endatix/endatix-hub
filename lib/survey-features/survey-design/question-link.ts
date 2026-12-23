import type { SurveyCreatorModel } from "survey-creator-core";
import { SURVEY_CREATOR_BUILT_IN_TAB } from "@/lib/survey-js";

/** `/pages/name:p/elements/name:city` ends in the element's name; an `index:` has none to look for. */
function nameAt(address: string): string | undefined {
  const last = address.slice(address.lastIndexOf("/") + 1);
  if (!last.startsWith("name:")) return undefined;
  return last
    .slice("name:".length)
    .replaceAll("~1", "/")
    .replaceAll("~0", "~");
}

/** The one question of this name; `undefined` when there is none, or more than one. */
function questionNamed(creator: SurveyCreatorModel, name: string) {
  const matches = creator.survey
    .getAllQuestions()
    .filter((question) => question.name === name);
  return matches.length === 1 ? matches[0] : undefined;
}

/** Shows a question in the designer; `undefined` when the canvas does not have it. */
export function questionLink(creator: SurveyCreatorModel, address: string) {
  const name = nameAt(address);
  if (name === undefined || !questionNamed(creator, name)) return undefined;
  return () => {
    const { designer } = SURVEY_CREATOR_BUILT_IN_TAB;
    creator.activeTab = designer;
    // The JSON tab stays open on text it cannot use, and the Creator can then have other questions.
    const question = questionNamed(creator, name);
    if (creator.activeTab !== designer || !question) return;
    creator.selectElement(question, undefined, false);
    // On its own: selecting the question that is already selected does not scroll to it.
    creator.focusElement(question, true);
  };
}
