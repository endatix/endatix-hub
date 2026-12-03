import sanitize from "sanitize-html";
import { SURVEY_VALUE_PROPERTY_NAMES } from "@/lib/survey-js";

function collectHtml(value: string, sources: Set<string>) {
  if (!/<img\b/i.test(value)) return;
  sanitize(value, {
    allowedTags: ["img"],
    allowedAttributes: { img: ["src"] },
    exclusiveFilter(frame) {
      if (frame.tag === "img" && frame.attribs.src)
        sources.add(frame.attribs.src);
      return false;
    },
  });
}

function collectAuthored(value: unknown, sources: Set<string>) {
  if (typeof value === "string") return collectHtml(value, sources);
  if (Array.isArray(value)) return value.forEach((item) => collectAuthored(item, sources));
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (!SURVEY_VALUE_PROPERTY_NAMES.has(key)) collectAuthored(child, sources);
  }
}

/** Every authored string in the definition participates; answers and remote catalogs do not. */
export function collectRichTextImageSources(definition: unknown): Set<string> {
  const sources = new Set<string>();
  collectAuthored(definition, sources);
  return sources;
}
