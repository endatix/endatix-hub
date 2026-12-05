import { useEffect } from "react";
import { SurveyCreator } from "survey-creator-react";
import { registerMarkdownRenderer } from "./markdown-renderer";
import registerRichTextEditor from "@/lib/survey-features/rich-text/rich-text-editor";
import { RICH_TEXT_EDITOR_TYPE } from "@/lib/survey-features/rich-text/ui/rich-text-editor.model";
import { SurveyInstanceCreatedEvent } from "survey-creator-core";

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

/** Creator surveys that edit settings, not the form: their text stays plain. The Theme tab's preview ("theme-tab") renders like the Preview tab. */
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
     * Disposers to clean up the markdown renderer when the component unmounts.
     */
    const disposers: Array<() => void> = [];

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

      const view = registerMarkdownRenderer(options.survey);
      disposers.push(view);
    };

    surveyCreator.toolbox.removeItem(RICH_TEXT_EDITOR_TYPE);
    surveyCreator.onSurveyInstanceCreated.add(handleSurveyInstanceCreated);

    if (surveyCreator.survey) {
      const view = registerMarkdownRenderer(surveyCreator.survey);
      disposers.push(view);
    }

    return () => {
      surveyCreator.onSurveyInstanceCreated.remove(handleSurveyInstanceCreated);
      disposers.forEach((disposer) => disposer?.());
    };
  }, [surveyCreator]);
}
