import sanitize from "sanitize-html";
import { htmlSanitizer } from "@/lib/utils/html-sanitizer";

/** A choice as SurveyJS hands it out: its label (may hold HTML) and its stored value. */
export interface ChoiceLabelSource {
  text: string;
  value: unknown;
}

/**
 * A choice label as plain text, for places only text fits (a tooltip, an
 * `aria-label`, a narrow cell, an export): tags removed, entities decoded.
 * A label with no visible text, such as an image alone, falls back to the
 * image's alt text, then to the choice value, so it never reads as blank.
 */
export function choiceLabelText({ text, value }: ChoiceLabelSource): string {
  return (
    htmlSanitizer.toPlainText(text ?? "").trim() ||
    imageAltText(text ?? "") ||
    String(value ?? "")
  );
}

function imageAltText(html: string): string {
  const alts: string[] = [];
  sanitize(html, {
    allowedTags: ["img"],
    allowedAttributes: { img: ["alt"] },
    transformTags: {
      img: (tagName, attribs) => {
        alts.push(attribs.alt ?? "");
        return { tagName, attribs };
      },
    },
  });
  // The parser hands attributes over with their entities already decoded.
  return alts
    .map((alt) => alt.trim())
    .filter(Boolean)
    .join(" ");
}
