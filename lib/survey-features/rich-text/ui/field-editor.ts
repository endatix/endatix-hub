import { Editor, type EditorOptions, type NodeViewRenderer } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { BackgroundColor, Color, TextStyle } from "@tiptap/extension-text-style";
import StarterKit from "@tiptap/starter-kit";
import { htmlSanitizer } from "@/lib/utils/html-sanitizer";
import { NATURAL_SIZE_ATTRIBUTE } from "@/lib/utils/natural-size";
import { readAlign } from "./image-settings-model";

function cssLength(value: unknown) {
  if (typeof value !== "string" || !value) return;
  return /^\d+$/.test(value) ? `${value}px` : value;
}

function declaredWidth(style: unknown) {
  if (typeof style !== "string" || !style) return "";
  const image = document.createElement("img");
  image.style.cssText = style;
  return image.style.width;
}

// A drag commits a number. Its box is stored as CSS so a later reopen does not
// stretch the image back to the pixel height the vendor view would apply.
function renderedSize(attrs: Record<string, unknown>) {
  if (typeof attrs.width !== "number") return { style: attrs.style };
  const image = document.createElement("img");
  image.style.cssText = typeof attrs.style === "string" ? attrs.style : "";
  image.style.width = `${attrs.width}px`;
  image.style.height = "auto";
  image.style.maxWidth = "100%";
  return { style: image.style.cssText };
}

// The vendor view writes `${width}px` and `${height}px` only while mounting,
// and it ignores an authored style. String sizes (`120`, `50%`, `120px`) are
// painted here, on the element only, so the stored tag stays the author's
// markup. A painted width keeps the image's proportions (height auto); a lone
// height sets the box by height beside the authored style's width, if any. A style that already sets a width is put back
// after the vendor's overwrite.
function paintLiveSize(root: HTMLElement, attrs: Record<string, unknown>) {
  const image = root.querySelector("img");
  if (!image) return;
  const style = typeof attrs.style === "string" ? attrs.style : undefined;
  if (typeof attrs.width === "string" && style && declaredWidth(style)) {
    image.style.cssText = style;
    return;
  }
  const width = cssLength(attrs.width);
  const height = cssLength(attrs.height);
  if (width) {
    image.style.width = width;
    image.style.height = "auto";
  } else if (height && attrs.width == null) {
    image.style.width = declaredWidth(style);
    image.style.height = height;
  }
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

// The frame carries the image's position as the dialog reads it, so the editor places it as respondents see it.
function paintImage(frame: HTMLElement, attrs: Record<string, unknown>) {
  paintLiveSize(frame, attrs);
  fitFrame(frame);
  const image = frame.querySelector("img");
  if (image) frame.dataset.align = readAlign(image);
}

const fieldImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: { default: null, parseHTML: element => element.getAttribute("width") },
      height: { default: null, parseHTML: element => element.getAttribute("height") },
      style: { default: null, renderHTML: renderedSize },
      srcset: { default: null },
      class: { default: null },
      role: { default: null },
      "data-image-label": { default: null },
      [NATURAL_SIZE_ATTRIBUTE]: { default: null },
    };
  },
  addNodeView() {
    const create = this.parent?.() as NodeViewRenderer | null | undefined;
    if (!create) return null;
    return (props) => {
      const view = create(props);
      if (view.dom instanceof HTMLElement) paintImage(view.dom, props.node.attrs);
      const update = view.update?.bind(view);
      view.update = (node, decorations, innerDecorations) => {
        const ok = update?.(node, decorations, innerDecorations) ?? false;
        if (ok && view.dom instanceof HTMLElement) paintImage(view.dom, node.attrs);
        return ok;
      };
      return view;
    };
  },
});

export function createFieldEditor(options: Partial<EditorOptions>) {
  return new Editor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false }, trailingNode: false, horizontalRule: false, gapcursor: false }),
      TextStyle, Color, BackgroundColor,
      fieldImage.configure({ inline: true, allowBase64: true, resize: {
        enabled: options.editable !== false, directions: ["bottom-right"], alwaysPreserveAspectRatio: true,
      } }),
    ],
    parseOptions: { preserveWhitespace: true },
    editorProps: { transformPastedHTML: html => htmlSanitizer.sanitize(html, htmlSanitizer.presets.editor) },
    ...options,
  });
}
