// Two expressions: one that checks for an inner tag at every character overflows the stack on very large text.
const WRAPPED_IN_PARAGRAPH_REGEX = /^<p>(.*)<\/p>$/i;
const PARAGRAPH_TAG_REGEX = /<\/?p>/i;
const ASCII_WHITESPACE = new Set([" ", "\t", "\n", "\r", "\f"]);

/**
 * Trims ASCII whitespace only, so non-breaking spaces that indent the text stay.
 * @param text - The text to trim.
 * @returns The trimmed text.
 */
export function trimAsciiWhitespace(text: string): string {
  let from = 0;
  let to = text.length;
  while (from < to && ASCII_WHITESPACE.has(text[from])) from++;
  while (to > from && ASCII_WHITESPACE.has(text[to - 1])) to--;
  return text.slice(from, to);
}

/**
 * Unwraps a single paragraph from the HTML text. It is used to remove the <p> tags from the text and ensure inline formatting when single paragraph is expected.
 * @param htmlText - The HTML text to unwrap.
 * @returns The unwrapped HTML text.
 */
export function unwrapSingleParagraph(htmlText: string): string {
  if (!htmlText || typeof htmlText !== "string") return "";

  const inner = WRAPPED_IN_PARAGRAPH_REGEX.exec(htmlText)?.[1];
  if (inner === undefined || PARAGRAPH_TAG_REGEX.test(inner)) return htmlText;

  return trimAsciiWhitespace(inner);
}
