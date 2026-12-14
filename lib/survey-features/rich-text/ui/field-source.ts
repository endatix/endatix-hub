import type { Editor } from "@tiptap/core";
import { Mark, type Node } from "@tiptap/pm/model";
import { isHistoryTransaction } from "@tiptap/pm/history";
import type { Transaction } from "@tiptap/pm/state";
import { Parser } from "htmlparser2";
import { htmlSanitizer } from "@/lib/utils/html-sanitizer";
import { breakBetweenWords } from "../break-between-words";
import { trimAsciiWhitespace, unwrapSingleParagraph } from "../rich-text-utils";

const EMPTY_PARAGRAPH = "<p></p>";
const STORED_BLANK_LINE = "<p><br /></p>";
const LONE_BREAK_PARAGRAPH = /<p>\s*<br\s*\/?>\s*<\/p>/gi;

/**
 * The stored value for the editor's HTML. A single line unwraps to inline HTML (hub#501). A blank
 * line is stored as a paragraph holding a line break, as Quill stored it: an empty paragraph has
 * no height where the survey renders the value. Words joined by non-breaking spaces get a break
 * opportunity; runs that indent the text are kept.
 */
export function normalizeAndSanitize(value: string) {
  return unwrapSingleParagraph(htmlSanitizer.sanitize(trimAsciiWhitespace(breakBetweenWords(value))))
    .replaceAll(EMPTY_PARAGRAPH, STORED_BLANK_LINE);
}

const ASCII_SPACE = new Set([" ", "\t", "\r", "\f"]);

/** Trims ASCII whitespace only, so authored non-breaking spaces stay. */
function trimAscii(text: string, start: boolean, end: boolean) {
  let from = 0;
  let to = text.length;
  while (start && from < to && ASCII_SPACE.has(text[from])) from++;
  while (end && to > from && ASCII_SPACE.has(text[to - 1])) to--;
  return text.slice(from, to);
}

/** Each newline in source text, with the ASCII whitespace around it, becomes one space. */
function collapseNewlines(text: string) {
  const lines = text.split("\n");
  if (lines.length === 1) return text;
  return lines.map((line, index) => trimAscii(line, index > 0, index < lines.length - 1)).join(" ");
}

/**
 * A newline in source text renders as a space, but the editor parses it as a hard break.
 * Turn each one, with the whitespace around it, into a single space. Code blocks keep theirs.
 */
function collapseSourceNewlines(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    if (!text.parentElement?.closest("pre")) text.nodeValue = collapseNewlines(text.nodeValue ?? "");
  }
  return template.innerHTML;
}

/**
 * The editor's HTML for a stored value: a blank line is an empty paragraph, not one holding a line
 * break, and words joined by non-breaking spaces wrap, as where the survey renders them.
 */
export function editableHtml(value: string) {
  const html = htmlSanitizer.sanitize(value, htmlSanitizer.presets.editor).replaceAll(LONE_BREAK_PARAGRAPH, EMPTY_PARAGRAPH);
  return breakBetweenWords(collapseSourceNewlines(html));
}

type Span = { start: number; end: number };
type ImageTag = Span & { src?: string; link?: Span | "shared" };
type OpenLink = Span & { images: ImageTag[]; elements: number; text: boolean };

function closeLink(link: OpenLink | undefined, end: number) {
  if (!link) return;
  const alone = link.images.length === 1 && link.elements === 1 && !link.text;
  link.images.forEach(tag => { tag.link = alone ? { start: link.start, end } : "shared"; });
}

function scanHandlers(tags: ImageTag[], at: () => Span) {
  const links: OpenLink[] = [];
  return {
    onopentag(name: string, attributes: Record<string, string>) {
      if (name === "a") {
        links.push({ ...at(), images: [], elements: 0, text: false });
        return;
      }
      links.forEach(link => link.elements++);
      if (name !== "img") return;
      const tag: ImageTag = { ...at(), src: attributes.src };
      tags.push(tag);
      links.forEach(link => link.images.push(tag));
    },
    ontext(text: string) { if (text.trim()) links.forEach(link => { link.text = true; }); },
    onclosetag(name: string) { if (name === "a") closeLink(links.pop(), at().end); },
  };
}

/**
 * Every `<img>` in the source, with its exact span, in document order. An image inside a link
 * also knows the link's span when the link holds that image alone, or "shared" when it holds more.
 */
function imageTags(source: string) {
  const tags: ImageTag[] = [];
  const parser: Parser = new Parser(scanHandlers(tags, () => ({ start: parser.startIndex, end: parser.endIndex + 1 })));
  parser.end(source);
  return tags;
}

const withoutLink = (marks: readonly Mark[]) => marks.filter(mark => mark.type.name !== "link");

function changedImage(before: Node, after: Node) {
  const start = before.content.findDiffStart(after.content);
  if (start === null) return;
  const end = before.content.findDiffEnd(after.content);
  const image = before.nodeAt(start);
  if (image?.type.name !== "image" || end?.a !== start + 1 || end.b !== start + 1) return;
  const replacement = after.nodeAt(start);
  if (replacement?.type !== image.type || !Mark.sameSet(withoutLink(image.marks), withoutLink(replacement.marks))) return;
  let index = 0;
  before.nodesBetween(0, start, node => { if (node.type === image.type) index++; });
  return { index, src: image.attrs.src, relinked: !Mark.sameSet(image.marks, replacement.marks) };
}

type ImageChange = NonNullable<ReturnType<typeof changedImage>>;

// A link change replaces the link that holds the image alone; a link shared with text cannot be patched.
function patchSpan(original: ImageTag, image: HTMLImageElement, relinked: boolean): { span: Span; html: string } | undefined {
  if (!relinked) return { span: original, html: image.outerHTML };
  if (original.link === "shared") return;
  const parent = image.parentElement;
  const linked = parent?.tagName === "A";
  if (linked && parent.childNodes.length !== 1) return;
  return { span: original.link ?? original, html: linked ? parent.outerHTML : image.outerHTML };
}

function patchImage(source: string, html: string, change: ImageChange) {
  const tags = imageTags(source);
  const original = tags[change.index];
  if (original?.src !== change.src) return;
  const template = document.createElement("template");
  template.innerHTML = html;
  const images = template.content.querySelectorAll("img");
  if (images.length !== tags.length) return;
  const patch = patchSpan(original, images[change.index], change.relinked);
  if (!patch) return;
  return source.slice(0, patch.span.start) + htmlSanitizer.sanitize(patch.html) + source.slice(patch.span.end);
}

/** Preserve exact source around a single image edit, including markup that
 * the editor's schema does not model. Undo can return to the original spelling. */
export class FieldSource {
  private readonly history: { doc: Node; source: string }[] = [];
  constructor(public value: string) {}

  update(editor: Editor, transaction: Transaction) {
    const html = editor.getHTML();
    const change = changedImage(transaction.before, editor.state.doc);
    const previous = isHistoryTransaction(transaction)
      ? this.history.findLast(entry => entry.doc.eq(editor.state.doc))?.source : undefined;
    if (change) {
      this.history.push({ doc: transaction.before, source: this.value });
      if (this.history.length > 100) this.history.shift();
    }
    this.value = previous ?? (change && patchImage(this.value, html, change)) ?? normalizeAndSanitize(html);
    return this.value;
  }
}
