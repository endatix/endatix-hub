import { useEffect } from "react";
import { SurveyModel } from "survey-core";
import { registerMarkdownRenderer } from "./markdown-renderer";
import { setRenderedImagePass, type RenderedImagePass } from "./rendered-image-pass";

export interface RichTextOptions {
  /** Runs on each image of the rendered markup; only where that markup is never saved (see `setRenderedImagePass`). */
  renderImage?: RenderedImagePass;
}

/**
 * Hook to register the markdown renderer for the survey model.
 * @param surveyModel - The survey model to register the markdown renderer for.
 * @param options - An image pass for the rendered markup.
 * @returns void
 */
export function useRichText(surveyModel: SurveyModel | null, { renderImage }: RichTextOptions = {}) {
  useEffect(() => {
    if (!surveyModel) {
      return;
    }

    const unsetPass = renderImage ? setRenderedImagePass(surveyModel, renderImage) : undefined;
    const view = registerMarkdownRenderer(surveyModel);
    return () => {
      view?.();
      unsetPass?.();
    };
  }, [surveyModel, renderImage]);
}
