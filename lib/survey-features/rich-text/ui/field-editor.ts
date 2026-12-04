import { Editor, type EditorOptions, type NodeViewRenderer } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { BackgroundColor, Color, TextStyle } from "@tiptap/extension-text-style";
import StarterKit from "@tiptap/starter-kit";
import { htmlSanitizer } from "@/lib/utils/html-sanitizer";

function cssWidth(value: unknown) {
  if (typeof value !== "string" || !value) return;
  return /^\d+$/.test(value) ? `${value}px` : value;
}

function styleDeclaresWidth(style: unknown) {
  if (typeof style !== "string" || !style) return false;
  const image = document.createElement("img");
  image.style.cssText = style;
  return image.style.width !== "";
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

// The vendor view writes `${width}px` only while mounting, and it ignores an
// authored style. String widths (`120`, `50%`, `120px`) are painted here, on
// the element only, so the stored tag stays the author's markup. A style that
// already sets a width is put back after that overwrite.
function paintLiveSize(root: HTMLElement, attrs: Record<string, unknown>) {
  const width = cssWidth(attrs.width);
  const image = root.querySelector("img");
  const style = typeof attrs.style === "string" ? attrs.style : undefined;
  const authoredWidth = typeof attrs.width === "string" && !!style && styleDeclaresWidth(style);
  if (image && style && authoredWidth) image.style.cssText = style;
  if (!image || !width || authoredWidth) return;
  image.style.width = width;
  image.style.height = "auto";
}

const fieldImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: { default: null, parseHTML: element => element.getAttribute("width") },
      height: { default: null, parseHTML: () => null, renderHTML: () => ({}) },
      style: { default: null, renderHTML: renderedSize },
      srcset: { default: null },
      class: { default: null },
      role: { default: null },
      "data-image-label": { default: null },
    };
  },
  addNodeView() {
    const create = this.parent?.() as NodeViewRenderer | null | undefined;
    if (!create) return null;
    return (props) => {
      const view = create(props);
      if (view.dom instanceof HTMLElement) paintLiveSize(view.dom, props.node.attrs);
      const update = view.update?.bind(view);
      view.update = (node, decorations, innerDecorations) => {
        const ok = update?.(node, decorations, innerDecorations) ?? false;
        if (ok && view.dom instanceof HTMLElement) paintLiveSize(view.dom, node.attrs);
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
