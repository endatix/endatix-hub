import sanitize from "sanitize-html";

/** Keys whose values are answer data or remote catalogs, never authored display text. */
const nonAuthoredKeys = new Set([
  "value",
  "defaultValue",
  "correctAnswer",
  "defaultRowValue",
  "defaultPanelValue",
  "valueTrue",
  "valueFalse",
  "setValue",
  "choicesByUrl",
]);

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
  if (typeof value === "string") {
    collectHtml(value, sources);
  } else if (Array.isArray(value)) {
    value.forEach((item) => collectAuthored(item, sources));
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (!nonAuthoredKeys.has(key)) collectAuthored(child, sources);
    }
  }
}

/** Every authored string in the definition participates; answers and remote catalogs do not. */
export function collectRichTextImageSources(definition: unknown): Set<string> {
  const sources = new Set<string>();
  collectAuthored(definition, sources);
  return sources;
}
