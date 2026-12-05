const NON_BREAKING_SPACE_REGEX = /&nbsp;|\xA0/gi;
const SINGLE_PARAGRAPH_REGEX = /^<p>(((?!<\/?p>).)*)<\/p>$/i;
const WHITESPACE = " ";

const NON_BREAKING_SPACE_ENTITY_REGEX = /&nbsp;/gi;
// A run of U+00A0 with a word character (not whitespace, not a tag bracket) on each side.
const WORD_JOINING_RUN_REGEX = /([^\s<>])(\u00A0+)(?=[^\s<>])/g;

/**
 * Lets the browser wrap text between words that are joined by non-breaking spaces (U+00A0 or
 * `&nbsp;`). Such text is one long word, and `overflow-wrap: break-word` splits it anywhere. The
 * last non-breaking space between two words becomes a plain space, so a run keeps its width.
 * Runs at the start or end of the text, next to a tag or a plain space, stay as authored (indentation).
 * @param text - The text or HTML to process.
 * @returns The text with a break opportunity between joined words.
 */
export function breakBetweenWords(text: string): string {
  if (!text || typeof text !== "string") return "";

  return text
    .replaceAll(NON_BREAKING_SPACE_ENTITY_REGEX, "\u00A0")
    .replaceAll(WORD_JOINING_RUN_REGEX, (_run, word: string, spaces: string) => `${word}${spaces.slice(1)}${WHITESPACE}`);
}

/**
 * Normalizes whitespace in the text.
 * @param text - The text to normalize.
 * @returns The normalized text.
 */
export function normalizeWhitespace(text: string): string {
  if (!text || typeof text !== "string") return "";

  const processed = text.replaceAll(NON_BREAKING_SPACE_REGEX, WHITESPACE);
  return processed.trim();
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
    return match[1].trim();
  }

  return htmlText;
}
