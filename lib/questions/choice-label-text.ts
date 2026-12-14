import { htmlSanitizer } from "@/lib/utils/html-sanitizer";

/** A choice as SurveyJS hands it out: its label (may hold HTML) and its stored value. */
export interface ChoiceLabelSource {
  text: string;
  value: string | number | boolean | null | undefined;
}

/**
 * A choice label as plain text, for places only text fits (a tooltip, an
 * `aria-label`, a narrow cell, an export): tags removed, entities decoded.
 * A label with no visible text, such as an image alone, falls back to the
 * image's alt text (`labelText`), then to the choice value, so it never reads
 * as blank.
 */
export function choiceLabelText({ text, value }: ChoiceLabelSource): string {
  return labelText(text) || String(value ?? "");
}

/** A label's visible text, else its images' alt text; empty when it has neither. */
export function labelText(html: string | undefined): string {
  return (
    htmlSanitizer.toPlainText(html ?? "").trim() ||
    htmlSanitizer.imageAltText(html ?? "")
  );
}
