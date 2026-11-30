import { Editor, Extension, type EditorOptions } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { BackgroundColor, Color, TextStyle } from "@tiptap/extension-text-style";
import StarterKit from "@tiptap/starter-kit";
import { htmlSanitizer } from "@/lib/utils/html-sanitizer";

// The vendor drag command commits numeric dimensions. Imported HTML dimensions
// are strings: leave their authored responsive CSS alone until the first drag.
function renderedSize(attrs: Record<string, unknown>) {
  if (typeof attrs.width !== "number") return { style: attrs.style };
  const image = document.createElement("img");
  image.style.cssText = typeof attrs.style === "string" ? attrs.style : "";
  image.style.width = `${attrs.width}px`;
  image.style.height = "auto";
  image.style.maxWidth = "100%";
  return { style: image.style.cssText };
}

// A cap with a percentage on the <img> (a choice image's `min(100%, 100px)`) cannot
// size Tiptap's shrink-to-fit resize frame, so the frame spanned the line and its
// outline and handle sat away from the image. In the editor only, the frame takes
// the cap and the image fills the frame; the stored HTML keeps the cap on the <img>.
function fitFrame(frame: HTMLElement) {
  const image = frame.querySelector("img");
  if (!image) return;
  const cap = image.style.maxWidth;
  const relative = cap.includes("%") && cap !== "100%";
  frame.style.maxWidth = relative ? cap : "";
  if (relative) image.style.maxWidth = "100%";
}

const fieldImage = Image.extend({
  addNodeView() {
    const create = this.parent?.();
    if (!create) return null;
    return props => {
      const view = create(props);
      const frame = view.dom as HTMLElement;
      const update = view.update?.bind(view);
      fitFrame(frame);
      if (update) view.update = (...args) => { const kept = update(...args); fitFrame(frame); return kept; };
      return view;
    };
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      width: { default: null, parseHTML: el => el.getAttribute("width") },
      style: { default: null, renderHTML: renderedSize },
      srcset: { default: null },
      class: { default: null },
      role: { default: null },
      "data-image-label": { default: null },
    };
  },
});

const fieldNavigation = Extension.create({
  name: "fieldNavigation",
  addKeyboardShortcuts() {
    return {
      Home: () => this.editor.commands.selectTextblockStart(),
      End: () => this.editor.commands.selectTextblockEnd(),
    };
  },
});

export function createFieldEditor(options: Partial<EditorOptions>) {
  return new Editor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false }, trailingNode: false }),
      TextStyle, Color, BackgroundColor, fieldNavigation,
      fieldImage.configure({ inline: true, allowBase64: true, resize: {
        enabled: options.editable !== false, directions: ["bottom-right"], alwaysPreserveAspectRatio: true,
      } }),
    ],
    parseOptions: { preserveWhitespace: "full" },
    editorProps: { transformPastedHTML: html => htmlSanitizer.sanitize(html, htmlSanitizer.presets.surveyHtml) },
    ...options,
  });
}
