import type { Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import type { Transaction } from "@tiptap/pm/state";
import type { ImageTarget } from "./image-settings-target";

function imagePositions(editor: Editor) {
  const positions: number[] = [];
  editor.state.doc.descendants((node, pos) => { if (node.type.name === "image") positions.push(pos); });
  return positions;
}

// A field image carries its link to the dialog as `data-link` ("" for none);
// a choice label has no link, since one would take the click that picks the choice.
function snapshotImages(editor: Editor, scope: ImageTarget["scope"]) {
  const template = document.createElement("template");
  template.innerHTML = editor.getHTML();
  const images = Array.from(template.content.querySelectorAll("img"));
  if (scope === "field") images.forEach(image => { image.dataset.link = image.closest("a[href]")?.getAttribute("href") ?? ""; });
  return images;
}

function withoutLink(image: HTMLImageElement) {
  const link = image.dataset.link;
  const plain = image.cloneNode(false) as HTMLImageElement;
  delete plain.dataset.link;
  return { plain, link };
}

function setLink(tr: Transaction, pos: number, link?: string) {
  const type = tr.doc.type.schema.marks.link;
  if (link === undefined || !type) return;
  tr.removeMark(pos, pos + 1, type);
  if (link) tr.addMark(pos, pos + 1, type.create({ href: link, target: "_blank", rel: "noopener noreferrer" }));
}

function insertHtml(plain: HTMLImageElement, link?: string) {
  if (!link) return plain.outerHTML;
  const anchor = document.createElement("a");
  anchor.href = link;
  anchor.append(plain);
  return anchor.outerHTML;
}

interface Snapshot { doc: Editor["state"]["doc"]; positions: number[]; insertion: number }

function committer(editor: Editor, { doc, positions, insertion }: Snapshot) {
  return (index: number, image: HTMLImageElement | null) => {
    if (editor.isDestroyed || !editor.isEditable || editor.state.doc !== doc) return false;
    const pos = positions[index] ?? insertion;
    const to = pos + (positions[index] === undefined ? 0 : 1);
    const chain = editor.chain().command(({ tr }) => Boolean(closeHistory(tr)));
    if (!image) return chain.deleteRange({ from: pos, to }).run();
    const { plain, link } = withoutLink(image);
    if (index === -1) return chain.insertContentAt(pos, insertHtml(plain, link)).run();
    const attrs = Object.fromEntries(Array.from(plain.attributes, attr => [attr.name, attr.value]));
    return chain.command(({ tr }) => {
      tr.setNodeMarkup(pos, undefined, attrs);
      setLink(tr, pos, link);
      return true;
    }).run();
  };
}

export function fieldImageTarget(editor: Editor, scope: ImageTarget["scope"], selected?: HTMLImageElement): ImageTarget {
  const snapshot = { doc: editor.state.doc, positions: imagePositions(editor), insertion: editor.state.selection.from };
  const visible = Array.from(editor.view.dom.querySelectorAll<HTMLImageElement>("img[src]"));
  return {
    scope, images: snapshotImages(editor, scope),
    selected: visible.indexOf(selected ?? visible[0]), commit: committer(editor, snapshot),
  };
}
