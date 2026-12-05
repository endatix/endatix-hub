import type { ClientStorageConfig } from "@endatix/storage-core";
import { canonicalContentImage } from "../../utils";
import {
  RICH_TEXT_DISPLAY_SELECTOR,
  RICH_TEXT_EDITING_SELECTOR,
} from "@/lib/survey-features/rich-text/rich-text-surfaces";
import { releaseImageBox } from "@/lib/survey-features/rich-text/reserved-image-box";
import { showEditorImage } from "./editor-image-preview";
import { endHoldBack, isHeldBack, storedImageSrc } from "./held-back-images";
import {
  ImageSrcProjector,
  type ImageProjection,
} from "./image-src-projection";

/** Resolves a canonical content image to a signed display URL, or null when it may not be read. */
export type ReadImage = (src: string) => Promise<string | null>;

/** Designer thumbnails (image settings) sit outside rich text but show the same stored images. */
function isDisplayImage(image: HTMLImageElement) {
  return image.matches("[data-image-thumbnail]") ||
    (image.closest(RICH_TEXT_DISPLAY_SELECTOR) && !image.closest(RICH_TEXT_EDITING_SELECTOR));
}

/** An editor image is shown through a stylesheet outside the editable HTML; any other display image by its src. */
function displayTarget(image: HTMLImageElement) {
  const editor = image.closest(".tiptap")?.closest<HTMLElement>(".rich-text-editor[id]");
  if (editor) return { editable: true as const, editor };
  if (isDisplayImage(image)) return { editable: false as const };
}

class DisplaySources {
  private active = true;
  private readonly projector = new ImageSrcProjector();

  constructor(
    private readonly config: ClientStorageConfig,
    private readonly read: ReadImage,
  ) {}

  async project(image: HTMLImageElement) {
    // A source written over a held-back image ends the hold-back: its alt text comes back.
    if (!isHeldBack(image)) endHoldBack(image);
    const target = displayTarget(image);
    const src = target && this.sourceToProject(image, target.editable);
    if (!src) return;
    const projection = this.projector.claim(image, src);
    if (!projection) return;
    if (isHeldBack(image)) this.projector.holdBack(image, image.getAttribute("src") ?? "");
    const signed = await this.read(src);
    if (!this.isCurrent(image, projection)) return;
    if (!signed) this.deny(image);
    else if (target.editable) showEditorImage(target.editor, src, signed);
    else this.show(image, signed);
  }

  private show(image: HTMLImageElement, signed: string) {
    this.projector.show(image, signed);
    endHoldBack(image);
  }

  /** A held-back image that may not be read gets no source: it shows its alt text, in its own box. */
  private deny(image: HTMLImageElement) {
    const heldBack = isHeldBack(image);
    this.projector.release(image);
    if (!heldBack) return;
    image.removeAttribute("src");
    endHoldBack(image);
    releaseImageBox(image);
  }

  /** An editable editor image keeps its stylesheet preview, so its source is never re-read while unchanged. */
  private sourceToProject(image: HTMLImageElement, editable: boolean): string | null {
    if (!this.active) return null;
    const src = canonicalContentImage(storedImageSrc(image), this.config);
    const previous = this.projector.current(image);
    return src && !(previous?.source === src && (editable || !previous.display || previous.heldBack)) ? src : null;
  }

  private isCurrent(image: HTMLImageElement, projection: ImageProjection) {
    return this.active && this.projector.isPending(image, projection);
  }

  /** Creator reads innerHTML on focus. Restore its canonical markup first. */
  restore(root: Element) {
    this.projector.restoreUnder(root);
  }

  stop(container: Element) {
    this.active = false;
    this.restore(container);
    container.querySelectorAll(".rich-text-editor > style[data-image-preview]").forEach(style => style.remove());
  }
}

function scan(node: Node, display: DisplaySources) {
  if (node instanceof HTMLImageElement) void display.project(node);
  else if (node instanceof Element) {
    node
      .querySelectorAll("img")
      .forEach((image) => void display.project(image));
  }
}

function observeImages(container: Element, display: DisplaySources) {
  const observer = new MutationObserver((changes) =>
    changes.forEach((change) => {
      if (change.type === "attributes") scan(change.target, display);
      else change.addedNodes.forEach((node) => scan(node, display));
    }),
  );
  observer.observe(container, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["src"],
  });
  scan(container, display);
  return observer;
}

function isInlineEditor(target: EventTarget | null): target is Element {
  // The editor keeps canonical markup itself (the preview is a stylesheet), so it is neither restored nor rescanned.
  return target instanceof Element && target.matches("[contenteditable=true]:not(.tiptap)");
}

function hasFocusWithin(editor: Element) {
  return editor.contains(document.activeElement);
}

/** Restore on focus so Creator edits canonical markup; project again a task after blur, once Creator has saved it. */
function bindInlineEditors(container: Element, display: DisplaySources) {
  const onFocus = (event: Event) => {
    if (isInlineEditor(event.target)) display.restore(event.target);
  };
  const onFocusOut = (event: Event) => {
    const editor = event.target;
    if (!isInlineEditor(editor)) return;
    setTimeout(() => {
      if (!hasFocusWithin(editor)) scan(editor, display);
    }, 0);
  };
  container.addEventListener("focus", onFocus, true);
  container.addEventListener("focusout", onFocusOut, true);
  return () => {
    container.removeEventListener("focus", onFocus, true);
    container.removeEventListener("focusout", onFocusOut, true);
  };
}

/**
 * Projects signed grants onto the canonical rich-text images under `container` until the returned
 * function runs, which restores the canonical markup.
 */
export function bindRichTextImages(
  container: Element,
  config: ClientStorageConfig,
  read: ReadImage,
) {
  const display = new DisplaySources(config, read);
  const observer = observeImages(container, display);
  const unbindEditors = bindInlineEditors(container, display);
  return () => {
    observer.disconnect();
    unbindEditors();
    display.stop(container);
  };
}
