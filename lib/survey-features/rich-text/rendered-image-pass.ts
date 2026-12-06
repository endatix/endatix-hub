import type { SurveyModel } from "survey-core";

/** Changes one `<img>` of a survey's rendered, sanitized markup before the browser sees it. */
export type RenderedImagePass = (image: HTMLImageElement) => void;

const passes = new WeakMap<SurveyModel, RenderedImagePass>();

/**
 * Runs `pass` on each image of the survey's rendered rich text and survey HTML until the
 * returned function runs. Only for surfaces whose markup is never saved: Creator serializes
 * its canvas markup, so a pass there would reach the stored definition.
 */
export function setRenderedImagePass(
  survey: SurveyModel,
  pass: RenderedImagePass,
): () => void {
  passes.set(survey, pass);
  return () => {
    if (passes.get(survey) === pass) passes.delete(survey);
  };
}

/** The survey's markup after its image pass. Parsed inert, so no image loads while it runs. */
export function applyRenderedImagePass(survey: SurveyModel, html: string): string {
  const pass = passes.get(survey);
  return pass ? applyImagePass(html, pass) : html;
}

/** Sanitized markup after `pass` ran on each of its images. Parsed inert, so no image loads while it runs. */
export function applyImagePass(html: string, pass: RenderedImagePass): string {
  if (!html.includes("<img")) return html;
  const template = document.createElement("template");
  template.innerHTML = html;
  template.content.querySelectorAll("img").forEach((image) => pass(image));
  return template.innerHTML;
}
