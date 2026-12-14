import { useMemo, useRef, type RefObject } from "react";
import type { HtmlConditionItem, SurveyModel } from "survey-core";

/** `locCompletedHtml` JSON: one string, or one per locale. */
type LocalizedHtml = string | Record<string, string>;
type FormCopy = { html: unknown; onCondition: HtmlConditionItem[] };
type SetAside = RefObject<FormCopy | null>;

export type CompletePageCopy = {
  /** Puts interim copy on the complete page, keeping the form's own copy for a save that succeeds. */
  showInterim: (survey: SurveyModel, html: LocalizedHtml) => void;
  /** Puts the form's own copy back once the API saved. */
  restore: (survey: SurveyModel) => void;
};

/**
 * The complete page while a completion saves or after it failed. SurveyJS shows a matching
 * `completedHtmlOnCondition` item before `completedHtml`, so both are set aside together, in every locale.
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

function showInterim(
  formCopy: SetAside,
  survey: SurveyModel,
  html: LocalizedHtml,
) {
  formCopy.current ??= {
    html: survey.locCompletedHtml.getJson(),
    onCondition: [...survey.completedHtmlOnCondition],
  };
  survey.completedHtmlOnCondition = [];
  setCompletedHtml(survey, html);
}

function restore(formCopy: SetAside, survey: SurveyModel) {
  if (formCopy.current === null) {
    return;
  }
  setCompletedHtml(survey, formCopy.current.html ?? {});
  survey.completedHtmlOnCondition = formCopy.current.onCondition;
  formCopy.current = null;
}

/** `setJson` changes the text without telling the rendered page; `strChanged` does, as the `completedHtml` setter would. */
function setCompletedHtml(survey: SurveyModel, html: unknown) {
  survey.locCompletedHtml.setJson(html);
  survey.locCompletedHtml.strChanged();
}
