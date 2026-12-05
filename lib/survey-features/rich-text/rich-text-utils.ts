const SINGLE_PARAGRAPH_REGEX = /^<p>(((?!<\/?p>).)*)<\/p>$/i;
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

  const match = SINGLE_PARAGRAPH_REGEX.exec(htmlText);
  if (match && match.length > 1) {
    return trimAsciiWhitespace(match[1]);
  }

  return htmlText;
}
