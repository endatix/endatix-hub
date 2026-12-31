import sanitize from "sanitize-html";
import { SURVEY_VALUE_PROPERTY_NAMES } from "@/lib/survey-js";

/** Elements and the attributes on them that load or link a file. */
const LINKING_ATTRIBUTES: Record<string, string[]> = {
  img: ["src"],
  a: ["href"],
  video: ["src", "poster"],
  audio: ["src"],
  source: ["src"],
};

const MARKUP = /<(img|a|video|audio|source)\b/i;
const PLAIN_LINK = /^https?:\/\/\S+$/i;
/** An unquoted address holds no unescaped parenthesis in CSS, which also keeps this quick on very large text. */
const CSS_URL = /url\(\s*(?:"([^"]+)"|'([^']+)'|([^"'()\s]+))\s*\)/gi;
const LINK_START = /^https?:\/\//i;

function collectMarkup(value: string, sources: Set<string>) {
  if (!MARKUP.test(value)) return;
  sanitize(value, {
    allowedTags: Object.keys(LINKING_ATTRIBUTES),
    allowedAttributes: LINKING_ATTRIBUTES,
    exclusiveFilter(frame) {
      for (const attribute of LINKING_ATTRIBUTES[frame.tag] ?? []) {
        const link = frame.attribs[attribute];
        if (link) sources.add(link);
      }
      return false;
    },
  });
}

function collectCssUrls(value: string, sources: Set<string>) {
  for (const [, doubleQuoted, singleQuoted, bare] of value.matchAll(CSS_URL)) {
    const link = (doubleQuoted ?? singleQuoted ?? bare).trim();
    if (LINK_START.test(link)) sources.add(link);
  }
}

function collectString(value: string, sources: Set<string>) {
  if (PLAIN_LINK.test(value)) {
    sources.add(value);
    return;
  }
  collectMarkup(value, sources);
  collectCssUrls(value, sources);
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
 * background, image links among them), file links in authored markup (`img`, `a`, `video`, `audio`,
 * `source`) and CSS `url()` values. Answers and remote catalogs do not participate. Callers compare the
 * content object each link names, so other links never match.
 */
export function collectAuthoredContentSources(definition: unknown): Set<string> {
  const sources = new Set<string>();
  collectAuthored(definition, sources);
  return sources;
}
