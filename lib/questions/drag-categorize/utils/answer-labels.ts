import { isAuthorText } from "@/lib/questions/author-choice-texts";
import { labelText } from "@/lib/questions/choice-label-text";
import { pdfPlainText } from "@/lib/utils/pdf-plain-text";
import type { ISurvey } from "survey-core";
import type { AnswerItemDisplay, AnswerZoneDisplay } from "./answer-display";

/** A zone title or item caption as the definition holds it, and its plain-text stand-in. */
export interface DragCategorizeLabel {
  /** The label as stored: may hold author HTML, or a respondent's carried-forward text. */
  text: string;
  /** What to show when `text` shows nothing: its alt text, else (for a zone) its value. */
  fallback: string;
}

/** A zone title; an image alone reads as its alt text, else the zone's value. */
export function zoneLabel(zone: AnswerZoneDisplay): DragCategorizeLabel {
  return { text: zone.title, fallback: labelText(zone.title) || zone.value };
}

/** An item caption; an image alone reads as its alt text, never the item id. */
export function itemLabel(item: AnswerItemDisplay): DragCategorizeLabel {
  return { text: item.text, fallback: labelText(item.text) };
}

/**
 * A label as PDF text, by the rule Submission Details' `AuthorText` shows it
 * with: its visible text, else its fallback. A value the author did not write
 * (a respondent's carried-forward text) that is only markup reads as typed, so
 * it never prints as an empty row. Visible text is read with `pdfPlainText`,
 * which also decodes doubly encoded entities for the PDF.
 */
export function pdfLabelText(
  { text, fallback }: DragCategorizeLabel,
  survey: ISurvey | null,
): string {
  const visible = pdfPlainText(text);
  if (visible.trim()) {
    return visible;
  }
  return fallback || (isAuthorText(survey, text) ? "" : text);
}
