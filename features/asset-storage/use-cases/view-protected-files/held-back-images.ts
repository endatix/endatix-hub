import type { ClientStorageConfig } from "@endatix/storage-core";
import { canonicalContentImage } from "../../utils";

/** Where a held-back image keeps its stored source until the rich-text projector signs it. */
export const STORED_SRC_ATTRIBUTE = "data-stored-src";
const STORED_ALT_ATTRIBUTE = "data-stored-alt";

/**
 * Moves a stored private content image's `src` aside in rendered markup, so the browser never
 * requests it unsigned. Its alt text waits too: a src-less image with alt text renders as text
 * and ignores its reserved box. Only for markup that is never saved (the public form).
 */
export function holdBackStoredImage(image: HTMLImageElement, config: ClientStorageConfig): boolean {
  const src = image.getAttribute("src");
  if (!src || !config.isEnabled || !config.isPrivate || !canonicalContentImage(src, config)) return false;
  image.setAttribute(STORED_SRC_ATTRIBUTE, src);
  image.removeAttribute("src");
  const alt = image.getAttribute("alt");
  if (alt) {
    image.setAttribute(STORED_ALT_ATTRIBUTE, alt);
    image.setAttribute("alt", "");
  }
  return true;
}

/** An image's source as stored: its src, or the source held back from it. */
export function storedImageSrc(image: Element): string {
  return image.getAttribute("src") ?? image.getAttribute(STORED_SRC_ATTRIBUTE) ?? "";
}

/** Whether the image's stored source is still held back (no src written yet). */
export function isHeldBack(image: Element): boolean {
  return !image.hasAttribute("src") && image.hasAttribute(STORED_SRC_ATTRIBUTE);
}

/** Gives a held-back image its alt text back, once it shows its signed source or cannot. */
export function restoreHeldAlt(image: Element): void {
  const alt = image.getAttribute(STORED_ALT_ATTRIBUTE);
  if (alt === null) return;
  image.setAttribute("alt", alt);
  image.removeAttribute(STORED_ALT_ATTRIBUTE);
}
