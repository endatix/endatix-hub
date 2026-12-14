import { useEffect } from "react";
import { SurveyCreator } from "survey-creator-react";
import { registerMarkdownRenderer } from "./markdown-renderer";
import registerRichTextEditor from "@/lib/survey-features/rich-text/rich-text-editor";
import { RICH_TEXT_EDITOR_TYPE } from "@/lib/survey-features/rich-text/ui/rich-text-editor.model";
import { SurveyInstanceCreatedEvent } from "survey-creator-core";
import type { SurveyModel } from "survey-core";
import { THEME_SETTINGS_GRID_SURVEY_AREA } from "@/lib/survey-features/infrastructure/creator-survey-bindings";

let isRichTextRegistered = false;

/**
 * Registers the rich text editor for the survey creator is registered once
 */
function ensureRichTextRegistered() {
  if (isRichTextRegistered) {
    return;
  }
  registerRichTextEditor();
  isRichTextRegistered = true;
}

ensureRichTextRegistered();

/** Creator areas whose survey is a settings grid. Their text stays plain; every other area renders rich text. */
const PROPERTY_GRID_AREAS: ReadonlySet<string> = new Set([
  "property-grid",
  THEME_SETTINGS_GRID_SURVEY_AREA,
]);

/**
 * Renderers on live Creator surveys. Preview and Themes build a new survey per visit, and
 * survey-core's dispose() clears its handlers, so disposed entries are pruned, not disposed.
 */
function createSurveyRenderers() {
  let rendered: Array<{ survey: SurveyModel; dispose: () => void }> = [];
  return {
    add(survey: SurveyModel) {
      rendered = rendered.filter((entry) => !entry.survey.isDisposed);
      rendered.push({ survey, dispose: registerMarkdownRenderer(survey) });
    },
    disposeAll() {
      rendered.forEach(({ dispose }) => dispose());
    },
  };
}

/**
 * Hook to register the markdown renderer for the survey creator.
 * @param surveyCreator - The survey creator to register the markdown renderer for.
 * @returns void
 */
export function useRichTextEditing(surveyCreator: SurveyCreator | null) {
  useEffect(() => {
    if (!surveyCreator) {
      return;
    }

    const renderers = createSurveyRenderers();

    /**
     * Renders rich text in every Creator survey except the settings grids.
     */
    const handleSurveyInstanceCreated = (
      _: unknown,
      options: SurveyInstanceCreatedEvent,
    ) => {
      if (!PROPERTY_GRID_AREAS.has(options.area)) {
        renderers.add(options.survey);
      }
    };

    surveyCreator.toolbox.removeItem(RICH_TEXT_EDITOR_TYPE);
    surveyCreator.onSurveyInstanceCreated.add(handleSurveyInstanceCreated);

    if (surveyCreator.survey) {
      renderers.add(surveyCreator.survey);
    }

    return () => {
      surveyCreator.onSurveyInstanceCreated.remove(handleSurveyInstanceCreated);
      renderers.disposeAll();
    };
  }, [surveyCreator]);
}
