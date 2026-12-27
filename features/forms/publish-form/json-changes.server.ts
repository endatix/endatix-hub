import "server-only";

import { createScanner, format } from "jsonc-parser";
import { linePatch } from "@/components/text-diff/text-diff";
import type { TextHunk } from "@/components/text-diff/text-hunks";
import type { DraftComparison } from "@/lib/endatix-api/forms/draft-types";

/** More lines than an author reads, few enough to open at once. */
export const MAX_LINES = 2000;
/** Characters of one survey. With `MAX_DEPTH` they bound the time to indent it, which nothing can stop once it runs. */
const MAX_LENGTH = 1_000_000;
/** Nested levels, as many as the API's parser reads. An indented text grows with every level. */
const MAX_DEPTH = 64;
/**
 * Milliseconds for indenting and comparing, which block every other request of this Hub. The clock is read
 * between the steps, so one of them can run over it: how long is up to `MAX_LENGTH` and `MAX_DEPTH`.
 */
const TIME = 300;
const LIMITS = {
  context: 3,
  maxEditLength: 4000,
  maxLines: 500_000,
};
const formatting = { insertSpaces: true, tabSize: 2, eol: "\n" };

export type JsonChanges = {
  hunks: TextHunk[];
  /** There is more than `hunks` holds. */
  isCut: boolean;
};

/** Reads the text as `format` does, so it also counts in a text that is not valid JSON. */
function isTooDeep(text: string) {
  const scanner = createScanner(text, true);
  let depth = 0;
  while (depth <= MAX_DEPTH) {
    scanner.scan();
    const start = text[scanner.getTokenOffset()];
    if (start === undefined) return false;
    if (start === "{" || start === "[") depth++;
    if (start === "}" || start === "]") depth--;
  }
  return true;
}

// Edits whitespace only, so number literals a JS number cannot hold stay as written.
function indented(json: string | undefined) {
  const text = unescaped(json ?? "");
  if (isTooDeep(text)) return undefined;
  // `applyEdits` copies the text for every edit: a minute for a survey of 1 MB.
  const parts: string[] = [];
  let at = 0;
  for (const { offset, length, content } of format(
    text,
    undefined,
    formatting,
  )) {
    parts.push(text.slice(at, offset), content);
    at = offset + length;
  }
  return [...parts, text.slice(at)].join("");
}

/** Characters the API writes as \uXXXX in valid JSON, as themselves. Quotes, backslashes and control characters stay. */
const unescaped = (json: string) =>
  json.replaceAll(
    /\\(?:u[\dA-Fa-f]{4}(?:\\u[Dd][C-Fc-f][\dA-Fa-f]{2})?|.)/g,
    (escape) => {
      if (escape.length === 2) return escape;
      const text: string = JSON.parse(`"${escape}"`);
      return /[\p{C}"\\]/u.test(text) ? escape : text;
    },
  );

/** The first hunks that fit, the last one shortened. */
function cut(hunks: readonly TextHunk[]): JsonChanges {
  const kept: TextHunk[] = [];
  let left = MAX_LINES;
  for (const hunk of hunks) {
    if (left <= 0) return { hunks: kept, isCut: true };
    kept.push({ ...hunk, lines: hunk.lines.slice(0, left) });
    left -= hunk.lines.length;
  }
  return { hunks: kept, isCut: left < 0 };
}

const isTooLong = (json = "") => json.length > MAX_LENGTH;

/**
 * The changed lines of both surveys as indented JSON; `undefined` when they are too long, too deeply nested, or too
 * much changed, to compare them by line in time.
 */
export function jsonChanges({
  publishedJson,
  draftJson,
}: Pick<DraftComparison, "publishedJson" | "draftJson">):
  | JsonChanges
  | undefined {
  if (isTooLong(publishedJson) || isTooLong(draftJson)) return undefined;
  const end = performance.now() + TIME;
  const published = indented(publishedJson);
  if (published === undefined || performance.now() >= end) return undefined;
  const draft = indented(draftJson);
  const timeout = end - performance.now();
  if (draft === undefined || timeout <= 0) return undefined;
  const patch = linePatch(published, draft, { ...LIMITS, timeout });
  return patch && cut(patch.hunks);
}
