const INDENT = 2;

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

/** The folder's metadata as the author edits it: pretty-printed, or as stored when it is not valid JSON. */
export function formatMetadataForEditing(metadata: string | null | undefined): string {
  const text = metadata ?? "";
  if (!text.trim()) return text;
  const parsed = parseJson(text);
  return parsed.ok ? JSON.stringify(parsed.value, null, INDENT) : text;
}

/**
 * The metadata to save. The API stores the text as sent and webhooks carry it, so when the
 * author changed only the formatting, the stored text is saved unchanged.
 */
export function metadataToSave(edited: string, original: string | null | undefined): string | null {
  const text = edited.trim();
  if (!text) return null;
  if (original) {
    const before = parseJson(original);
    const after = parseJson(text);
    if (before.ok && after.ok && JSON.stringify(before.value) === JSON.stringify(after.value)) {
      return original;
    }
  }
  return text;
}
