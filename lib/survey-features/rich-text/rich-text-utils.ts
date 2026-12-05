import { Parser } from "htmlparser2";

const NON_BREAKING_SPACE_REGEX = /&nbsp;|\xA0/gi;
const SINGLE_PARAGRAPH_REGEX = /^<p>(((?!<\/?p>).)*)<\/p>$/i;
const WHITESPACE = " ";

const NON_BREAKING_SPACE = "\u00A0";
const NON_BREAKING_SPACE_RUN_REGEX = /\u00A0+/g;
const WHITESPACE_REGEX = /\s/;
const VERBATIM_TAGS = new Set(["pre", "code"]);
const BOUNDARY_TAGS = new Set([
  "address", "article", "aside", "blockquote", "br", "caption", "dd", "div", "dl", "dt", "figcaption",
  "figure", "footer", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "li", "ol", "p", "pre",
  "section", "table", "tbody", "td", "tfoot", "th", "thead", "tr", "ul",
]);

/** A text node in the source: its exact span, its decoded value, and whether it is code. */
type TextNode = { start: number; end: number; text: string; verbatim: boolean };
/** A text node, or null where a block boundary or line break separates text. */
type Flow = (TextNode | null)[];

function readFlow(html: string): Flow {
  const flow: Flow = [];
  let verbatimDepth = 0;
  const boundary = (name: string) => {
    if (BOUNDARY_TAGS.has(name)) flow.push(null);
  };
  const parser = new Parser({
    onopentag(name) {
      boundary(name);
      if (VERBATIM_TAGS.has(name)) verbatimDepth++;
    },
    onclosetag(name) {
      boundary(name);
      if (VERBATIM_TAGS.has(name)) verbatimDepth = Math.max(0, verbatimDepth - 1);
    },
    ontext(text) {
      const last = flow.at(-1);
      if (last && last.end === parser.startIndex) {
        last.text += text;
        last.end = parser.endIndex + 1;
      } else {
        flow.push({ start: parser.startIndex, end: parser.endIndex + 1, text, verbatim: verbatimDepth > 0 });
      }
    },
  });
  parser.end(html);
  return flow;
}

/** The character beside each text node in reading order, across inline tags; "" at a boundary. */
function neighbours(flow: Flow) {
  const before = new Map<TextNode, string>();
  const after = new Map<TextNode, string>();
  let previous = "";
  for (const node of flow) {
    if (node) before.set(node, previous);
    previous = node ? (node.text.at(-1) ?? previous) : "";
  }
  let next = "";
  for (let index = flow.length - 1; index >= 0; index--) {
    const node = flow[index];
    if (node) after.set(node, next);
    next = node ? (node.text.at(0) ?? next) : "";
  }
  return { before, after };
}

const isWordCharacter = (character: string) => character !== "" && !WHITESPACE_REGEX.test(character);

/** The last U+00A0 of each run with a word character on both sides becomes a plain space. */
function breakRuns(text: string, before: string, after: string) {
  return text.replaceAll(NON_BREAKING_SPACE_RUN_REGEX, (run: string, offset: number) => {
    const left = offset > 0 ? text[offset - 1] : before;
    const right = offset + run.length < text.length ? text[offset + run.length] : after;
    if (!isWordCharacter(left) || !isWordCharacter(right)) return run;
    return `${run.slice(1)}${WHITESPACE}`;
  });
}

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/**
 * Lets the browser wrap text between words that are joined by non-breaking spaces (U+00A0). Such
 * text is one long word, and `overflow-wrap: break-word` splits it anywhere. The last U+00A0 of a
 * run between two words becomes a plain space, so the run keeps its width; words count across
 * inline tags. Runs at a block boundary or line break, or next to whitespace, stay as authored
 * (indentation), and so do `pre` and `code`. Only changed text nodes are rewritten; markup and
 * attributes are left byte for byte.
 * @param html - The HTML to process.
 * @returns The HTML with a break opportunity between joined words.
 */
export function breakBetweenWords(html: string): string {
  if (!html || typeof html !== "string") return "";
  // Sanitized and DOM-serialized HTML spells U+00A0 as itself or as `&nbsp;`.
  if (!html.includes(NON_BREAKING_SPACE) && !html.includes("&nbsp;")) return html;

  const flow = readFlow(html);
  const { before, after } = neighbours(flow);
  let result = "";
  let copied = 0;
  for (const node of flow) {
    if (!node || node.verbatim || !node.text.includes(NON_BREAKING_SPACE)) continue;
    const text = breakRuns(node.text, before.get(node) ?? "", after.get(node) ?? "");
    if (text === node.text) continue;
    result += html.slice(copied, node.start) + escapeText(text);
    copied = node.end;
  }
  return result + html.slice(copied);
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
