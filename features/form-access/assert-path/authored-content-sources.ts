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

const PLAIN_LINK = /^https?:\/\/\S+$/i;

function collectString(value: string, sources: Set<string>) {
  if (PLAIN_LINK.test(value)) sources.add(value);
  else collectHtml(value, sources);
}

function collectAuthored(value: unknown, sources: Set<string>) {
  if (typeof value === "string") return collectString(value, sources);
  if (Array.isArray(value)) return value.forEach((item) => collectAuthored(item, sources));
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (!SURVEY_VALUE_PROPERTY_NAMES.has(key)) collectAuthored(child, sources);
  }
}

/**
 * The links the definition's authored content holds: every authored string that is a whole link (logo,
 * background, image links among them) and image sources in authored HTML. Answers and remote catalogs
 * do not participate. Callers compare canonical content links, so other links never match.
 */
export function collectAuthoredContentSources(definition: unknown): Set<string> {
  const sources = new Set<string>();
  collectAuthored(definition, sources);
  return sources;
}
