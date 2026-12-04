import type { Editor } from "@tiptap/core";
import { Mark, type Node } from "@tiptap/pm/model";
import { isHistoryTransaction } from "@tiptap/pm/history";
import type { Transaction } from "@tiptap/pm/state";
import { Parser } from "htmlparser2";
import { htmlSanitizer } from "@/lib/utils/html-sanitizer";
import { normalizeWhitespace, unwrapSingleParagraph } from "../rich-text-utils";

export function normalizeAndSanitize(value: string) {
  return unwrapSingleParagraph(htmlSanitizer.sanitize(normalizeWhitespace(value)));
}

type ImageTag = { start: number; end: number; src?: string };

/** Every `<img>` in the source, with its exact span, in document order. */
function imageTags(source: string) {
  const tags: ImageTag[] = [];
  const parser = new Parser({
    onopentag(name, attributes) {
      if (name === "img") tags.push({ start: parser.startIndex, end: parser.endIndex + 1, src: attributes.src });
    },
  });
  parser.end(source);
  return tags;
}

function changedImage(before: Node, after: Node) {
  const start = before.content.findDiffStart(after.content);
  if (start === null) return;
  const end = before.content.findDiffEnd(after.content);
  const image = before.nodeAt(start);
  if (image?.type.name !== "image" || end?.a !== start + 1 || end.b !== start + 1) return;
  const replacement = after.nodeAt(start);
  if (replacement?.type !== image.type || !Mark.sameSet(image.marks, replacement.marks)) return;
  let index = 0;
  before.nodesBetween(0, start, node => { if (node.type === image.type) index++; });
  return { index, src: image.attrs.src };
}

function patchImage(source: string, html: string, change: NonNullable<ReturnType<typeof changedImage>>) {
  const tags = imageTags(source);
  const original = tags[change.index];
  if (original?.src !== change.src) return;
  const template = document.createElement("template");
  template.innerHTML = html;
  const images = template.content.querySelectorAll("img");
  if (images.length !== tags.length) return;
  return source.slice(0, original.start) + htmlSanitizer.sanitize(images[change.index].outerHTML) + source.slice(original.end);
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
