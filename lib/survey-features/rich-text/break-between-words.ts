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

/** The text nodes between block boundaries: inline tags do not separate words. */
function blocks(flow: FlowItem[]) {
  const result: TextNode[][] = [[]];
  for (const item of flow) {
    if (item === BOUNDARY) result.push([]);
    else result.at(-1)?.push(item);
  }
  return result.filter(block => block.length > 0);
}

const isWordCharacter = (character = "") => character !== "" && !WHITESPACE_REGEX.test(character);

/** Where each text node starts in the block's joined text. */
function nodeStarts(block: TextNode[]) {
  const starts: number[] = [];
  let length = 0;
  for (const node of block) {
    starts.push(length);
    length += node.text.length;
  }
  return starts;
}

function nodeAt(starts: number[], position: number) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (starts[middle] <= position) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** The last U+00A0 of a run that sits outside code, as its node and offset. */
function lastBreakable(block: TextNode[], starts: number[], run: { from: number; to: number }) {
  for (let position = run.to - 1; position >= run.from; position--) {
    const index = nodeAt(starts, position);
    if (!block[index].verbatim) return { node: block[index], offset: position - starts[index] };
  }
}

/** The U+00A0 positions, per text node, that become plain spaces: one per run between two words. */
function breaksIn(block: TextNode[]) {
  const text = block.map(node => node.text).join("");
  const starts = nodeStarts(block);
  const breaks = new Map<TextNode, Set<number>>();
  for (const run of text.matchAll(NON_BREAKING_SPACE_RUN_REGEX)) {
    const end = run.index + run[0].length;
    if (!isWordCharacter(text[run.index - 1]) || !isWordCharacter(text[end])) continue;
    const found = lastBreakable(block, starts, { from: run.index, to: end });
    if (found) breaks.set(found.node, (breaks.get(found.node) ?? new Set<number>()).add(found.offset));
  }
  return breaks;
}

function withSpacesAt(text: string, offsets: Set<number>) {
  let result = "";
  for (let offset = 0; offset < text.length; offset++) result += offsets.has(offset) ? WHITESPACE : text[offset];
  return result;
}

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/**
 * Lets the browser wrap text between words that are joined by non-breaking spaces (U+00A0). Such
 * text is one long word, and `overflow-wrap: break-word` splits it anywhere. The last U+00A0 of a
 * run between two words becomes a plain space, so the run keeps its width; words and runs count across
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

  const breaks = new Map(blocks(readFlow(html)).flatMap(block => [...breaksIn(block)]));
  let result = "";
  let copied = 0;
  for (const [node, offsets] of breaks) {
    result += html.slice(copied, node.start) + escapeText(withSpacesAt(node.text, offsets));
    copied = node.end;
  }
  return result + html.slice(copied);
}
