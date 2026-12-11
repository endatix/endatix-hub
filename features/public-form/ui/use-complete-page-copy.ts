import { useMemo, useRef, type RefObject } from "react";
import type { HtmlConditionItem, SurveyModel } from "survey-core";

type FormCopy = { html: string; onCondition: HtmlConditionItem[] };
type SetAside = RefObject<FormCopy | null>;

export type CompletePageCopy = {
  /** Puts interim copy on the complete page, keeping the form's own copy for a save that succeeds. */
  showInterim: (survey: SurveyModel, html: string) => void;
  /** Puts the form's own copy back once the API saved. */
  restore: (survey: SurveyModel) => void;
};

/**
 * The complete page while a completion saves or after it failed. SurveyJS shows a matching
 * `completedHtmlOnCondition` item before `completedHtml`, so both are set aside together.
 */
export function useCompletePageCopy(): CompletePageCopy {
  const formCopy = useRef<FormCopy | null>(null);

  return useMemo(
    () => ({
      showInterim: (survey, html) => showInterim(formCopy, survey, html),
      restore: (survey) => restore(formCopy, survey),
    }),
    [],
  );
}

function showInterim(formCopy: SetAside, survey: SurveyModel, html: string) {
  formCopy.current ??= {
    html: survey.completedHtml ?? "",
    onCondition: [...survey.completedHtmlOnCondition],
  };
  survey.completedHtmlOnCondition = [];
  survey.completedHtml = html;
}

function restore(formCopy: SetAside, survey: SurveyModel) {
  if (formCopy.current === null) {
    return;
  }
  survey.completedHtml = formCopy.current.html;
  survey.completedHtmlOnCondition = formCopy.current.onCondition;
  formCopy.current = null;
}
