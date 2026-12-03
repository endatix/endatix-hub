import type { ClientStorageConfig } from "@endatix/storage-core";
import { canonicalContentImage } from "../../utils";
import {
  RICH_TEXT_DISPLAY_SELECTOR,
  RICH_TEXT_EDITING_SELECTOR,
} from "@/lib/survey-features/rich-text/rich-text-surfaces";

/** Resolves a canonical content image to a signed display URL, or null when it may not be read. */
export type ReadImage = (src: string) => Promise<string | null>;

function isDisplayImage(image: HTMLImageElement) {
  return image.closest(RICH_TEXT_DISPLAY_SELECTOR) && !image.closest(RICH_TEXT_EDITING_SELECTOR);
}

// Not enrich-image-urls.ts: that one rewrites src through the cached `urls` resolver; this one asks for
// `richTextImages` grants (definition-checked) and restores canonical markup before the Creator edits it.
type Projection = { source: string; display?: string };

class DisplaySources {
  private readonly projections = new WeakMap<HTMLImageElement, Projection>();
  private active = true;

  constructor(
    private readonly config: ClientStorageConfig,
    private readonly read: ReadImage,
  ) {}

  async project(image: HTMLImageElement) {
    const src = this.sourceToProject(image);
    if (!src) return;
    const projection: Projection = { source: src };
    this.projections.set(image, projection);
    const signed = await this.read(src);
    if (!this.isCurrent(image, projection)) return;
    if (!signed) { this.projections.delete(image); return; }
    projection.display = signed;
    image.src = signed;
  }

  private sourceToProject(image: HTMLImageElement): string | null {
    if (!this.active || !isDisplayImage(image)) return null;
    const src = canonicalContentImage(image.getAttribute("src") ?? "", this.config);
    const previous = this.projections.get(image);
    return src && !(previous?.source === src && !previous.display) ? src : null;
  }

  private isCurrent(image: HTMLImageElement, projection: Projection) {
    return this.active && this.projections.get(image) === projection && image.getAttribute("src") === projection.source;
  }

  /** Creator reads innerHTML on focus. Restore its canonical markup first. */
  restore(root: Element) {
    for (const image of root.querySelectorAll("img")) {
      const projected = this.projections.get(image);
      if (projected && projected.display === image.getAttribute("src")) image.src = projected.source;
      this.projections.delete(image);
    }
  }

  stop(container: Element) {
    this.active = false;
    this.restore(container);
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
  return target instanceof Element && target.matches("[contenteditable=true]");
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
