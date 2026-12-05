import { useEffect } from "react";
import { SurveyCreator } from "survey-creator-react";
import { registerMarkdownRenderer } from "./markdown-renderer";
import registerRichTextEditor from "@/lib/survey-features/rich-text/rich-text-editor";
import { RICH_TEXT_EDITOR_TYPE } from "@/lib/survey-features/rich-text/ui/rich-text-editor.model";
import { SurveyInstanceCreatedEvent } from "survey-creator-core";
import type { SurveyModel } from "survey-core";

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

/**
 * Creator areas whose survey is a settings grid, so its text stays plain.
 * Every other Creator survey renders rich text, the Themes tab preview ("theme-tab") included.
 */
const PROPERTY_GRID_AREAS: ReadonlySet<string> = new Set([
  "property-grid",
  "theme-tab:property-grid",
]);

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

    /**
     * Renderers on live Creator surveys. Preview and Themes rebuild their survey on each visit,
     * and a disposed survey has already dropped its handlers, so its entry is pruned.
     */
    let rendered: Array<{ survey: SurveyModel; dispose: () => void }> = [];

    /**
     * Registers the markdown renderer for the Preview mode (not the editing mode) of the survey creator.
     */
    const handleSurveyInstanceCreated = (
      _: unknown,
      options: SurveyInstanceCreatedEvent,
    ) => {
      if (PROPERTY_GRID_AREAS.has(options.area)) {
        return;
      }

      rendered = rendered.filter(({ survey }) => !survey.isDisposed);
      rendered.push({
        survey: options.survey,
        dispose: registerMarkdownRenderer(options.survey),
      });
    };

    surveyCreator.toolbox.removeItem(RICH_TEXT_EDITOR_TYPE);
    surveyCreator.onSurveyInstanceCreated.add(handleSurveyInstanceCreated);

    const disposeDesigner = surveyCreator.survey
      ? registerMarkdownRenderer(surveyCreator.survey)
      : undefined;

    return () => {
      surveyCreator.onSurveyInstanceCreated.remove(handleSurveyInstanceCreated);
      disposeDesigner?.();
      rendered.forEach(({ dispose }) => dispose());
    };
  }, [surveyCreator]);
}
