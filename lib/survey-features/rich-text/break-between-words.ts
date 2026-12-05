import { Parser } from "htmlparser2";

const WHITESPACE = " ";
const NON_BREAKING_SPACE = " ";
const NON_BREAKING_SPACE_RUN_REGEX = / +/g;
const WHITESPACE_REGEX = /\s/;
const VERBATIM_TAGS = new Set(["pre", "code"]);
const BOUNDARY_TAGS = new Set([
  "address", "article", "aside", "blockquote", "br", "caption", "dd", "div", "dl", "dt", "figcaption",
  "figure", "footer", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "li", "ol", "p", "pre",
  "section", "table", "tbody", "td", "tfoot", "th", "thead", "tr", "ul",
]);
const BOUNDARY = "boundary";

type TextNode = { start: number; end: number; text: string; verbatim: boolean };
type FlowItem = TextNode | typeof BOUNDARY;
type Adjacent = { before: string; after: string };

function appendText(flow: FlowItem[], node: TextNode) {
  const last = flow.at(-1);
  if (last && last !== BOUNDARY && last.end === node.start) {
    last.text += node.text;
    last.end = node.end;
  } else {
    flow.push(node);
  }
}

function readFlow(html: string) {
  const flow: FlowItem[] = [];
  let verbatimDepth = 0;
  const onTag = (name: string, depthChange: number) => {
    if (BOUNDARY_TAGS.has(name)) flow.push(BOUNDARY);
    if (VERBATIM_TAGS.has(name)) verbatimDepth = Math.max(0, verbatimDepth + depthChange);
  };
  const parser = new Parser({
    onopentag: name => onTag(name, 1),
    onclosetag: name => onTag(name, -1),
    ontext: text => appendText(flow, { start: parser.startIndex, end: parser.endIndex + 1, text, verbatim: verbatimDepth > 0 }),
  });
  parser.end(html);
  return flow;
}

function adjacentCharactersAcrossInlineTags(flow: FlowItem[]) {
  const adjacent = new Map<TextNode, Adjacent>();
  let previous = "";
  for (const item of flow) {
    if (item !== BOUNDARY) adjacent.set(item, { before: previous, after: "" });
    previous = item === BOUNDARY ? "" : (item.text.at(-1) ?? previous);
  }
  let next = "";
  for (let index = flow.length - 1; index >= 0; index--) {
    const item = flow[index];
    const entry = item === BOUNDARY ? undefined : adjacent.get(item);
    if (entry) entry.after = next;
    next = item === BOUNDARY ? "" : (item.text.at(0) ?? next);
  }
  return adjacent;
}

const isWordCharacter = (character: string) => character !== "" && !WHITESPACE_REGEX.test(character);

const lastSpaceBreaks = (run: string) => `${run.slice(1)}${WHITESPACE}`;

function breakRunsBetweenWords(text: string, { before, after }: Adjacent) {
  return text.replaceAll(NON_BREAKING_SPACE_RUN_REGEX, (run: string, offset: number) => {
    const left = offset > 0 ? text[offset - 1] : before;
    const right = offset + run.length < text.length ? text[offset + run.length] : after;
    return isWordCharacter(left) && isWordCharacter(right) ? lastSpaceBreaks(run) : run;
  });
}

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const breakableText = (item: FlowItem): item is TextNode =>
  item !== BOUNDARY && !item.verbatim && item.text.includes(NON_BREAKING_SPACE);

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
  const adjacent = adjacentCharactersAcrossInlineTags(flow);
  let result = "";
  let copied = 0;
  for (const node of flow.filter(breakableText)) {
    const text = breakRunsBetweenWords(node.text, adjacent.get(node) ?? { before: "", after: "" });
    if (text === node.text) continue;
    result += html.slice(copied, node.start) + escapeText(text);
    copied = node.end;
  }
  return result + html.slice(copied);
}
