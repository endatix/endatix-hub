import { useMemo } from "react";
import type { SurveyCreatorModel } from "survey-creator-core";
import type { Question } from "survey-core";
import type { FormCheckFinding } from "@/lib/endatix-api/forms/types";
import { ENDATIX_CREATOR_TAB } from "@/lib/survey-js/creator/tabs";
import { surveyLocation } from "./survey-location";

export type QuestionLink = (finding: FormCheckFinding) => (() => void) | undefined;
type Editor = {creator: SurveyCreatorModel | null; controller: {localDocument: string}};

function questionName(location: string, document: unknown) {
  const {node} = surveyLocation(document, location);
  return node && typeof node === "object" && "name" in node ? node.name : undefined;
}

function uniqueQuestion(creator: SurveyCreatorModel | null, name: unknown) {
  if (!creator || typeof name !== "string") return;
  const matches = creator.survey.getAllQuestions().filter(question => question.name === name);
  return matches.length === 1 ? matches[0] : undefined;
}

function revealQuestion(creator: SurveyCreatorModel, question: Question) {
  creator.selectElement(question, undefined, false);
  // Creator materializes off-screen pages asynchronously. Only scroll once it has done so.
  creator.focusElement(question, false, question, undefined, false, () => {
    if (creator.selectedElement !== question || !creator.rootElement?.isConnected) return;
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
    creator.survey.scrollElementToTop({
      element:question, question, id:question.renderedId, passedRootElement:creator.rootElement, scrollIfVisible:false,
      scrollIntoViewOptions:{block:"center",behavior},
      onScolledCallback:() => {
        if (creator.selectedElement !== question || document.activeElement !== document.body) return;
        const target = creator.rootElement.querySelector(`#${CSS.escape(question.renderedId)}`);
        target?.closest<HTMLElement>("[tabindex]")?.focus({preventScroll:true});
      },
    });
  });
}

function resolveNames(json: string) {
  let document: unknown;
  return (location: string) => {
    if (!location.startsWith("/")) return location;
    document ??= JSON.parse(json);
    return questionName(location, document);
  };
}

export function useQuestionLink(draft: Editor): QuestionLink {
  const json = draft.controller.localDocument;
  const resolveName = useMemo(() => resolveNames(json), [json]);
  return finding => {
    if (!finding.path?.element || finding.code.includes("unknown-type")) return;
    const name = resolveName(finding.path.element);
    const creator = draft.creator;
    if (!creator || !uniqueQuestion(creator, name)) return;
    return () => {
      if (creator.isDisposed || json !== draft.controller.localDocument) return;
      creator.activeTab = ENDATIX_CREATOR_TAB.designer;
      const question = uniqueQuestion(creator, name);
      if (!question) return;
      revealQuestion(creator, question);
    };
  };
}
