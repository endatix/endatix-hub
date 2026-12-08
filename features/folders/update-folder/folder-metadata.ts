const INDENT = 2;
const JSON_WHITESPACE = new Set([" ", "\t", "\n", "\r"]);

/** The JSON text without the whitespace between its tokens; strings are kept as written. */
function minifyJson(text: string): string {
  let result = "";
  let inString = false;
  let escaped = false;
  for (const char of text) {
    if (escaped) {
      escaped = false;
    } else if (inString) {
      escaped = char === "\\";
      if (char === '"') inString = false;
    } else if (JSON_WHITESPACE.has(char)) {
      continue;
    } else if (char === '"') {
      inString = true;
    }
    result += char;
  }
  return result;
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

/**
 * The folder's metadata as the author edits it: pretty-printed, or as stored when it is not valid
 * JSON or when reprinting would change it (a number JavaScript rounds, an escape, an exponent).
 */
export function formatMetadataForEditing(metadata: string | null = ""): string {
  if (!metadata?.trim()) return metadata ?? "";
  const parsed = parseJson(metadata);
  if (!parsed.ok || JSON.stringify(parsed.value) !== minifyJson(metadata)) return metadata;
  return JSON.stringify(parsed.value, null, INDENT);
}

/**
 * The metadata to save. The API stores the text as sent and webhooks carry it, so when the
 * author changed only the whitespace, the stored text is saved unchanged. The comparison is on
 * the text, never on parsed values, so an edit to a large number is not lost to rounding.
 */
export function metadataToSave(edited: string, original: string | null | undefined): string | null {
  const text = edited.trim();
  if (!text) return null;
  if (original && minifyJson(text) === minifyJson(original)) return original;
  return text;
}
