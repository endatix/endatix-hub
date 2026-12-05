import type { ClientStorageConfig } from "@endatix/storage-core";
import { naturalSizePlaceholder } from "@/lib/survey-features/rich-text/reserved-image-box";
import { canonicalContentImage } from "../../utils";

/** Where a held-back image keeps its stored source until the rich-text projector signs it. */
export const STORED_SRC_ATTRIBUTE = "data-stored-src";
const STORED_ALT_ATTRIBUTE = "data-stored-alt";

/**
 * Moves a stored private content image's `src` aside in rendered markup, so the browser never
 * requests it unsigned. With a recorded natural size, a transparent placeholder of that size takes
 * the src, so the image keeps its final box. Without one the src is removed, and the alt text waits
 * too: a src-less image with alt text renders as text. Only for markup that is never saved.
 */
export function holdBackStoredImage(image: HTMLImageElement, config: ClientStorageConfig): boolean {
  const src = image.getAttribute("src");
  if (!src || !config.isEnabled || !config.isPrivate || !canonicalContentImage(src, config)) return false;
  image.setAttribute(STORED_SRC_ATTRIBUTE, src);
  const placeholder = naturalSizePlaceholder(image);
  if (placeholder) {
    image.setAttribute("src", placeholder);
    return true;
  }
  image.removeAttribute("src");
  const alt = image.getAttribute("alt");
  if (alt) {
    image.setAttribute(STORED_ALT_ATTRIBUTE, alt);
    image.setAttribute("alt", "");
  }
  return true;
}

/** An image's source as stored: the source held back from it, or its src. */
export function storedImageSrc(image: Element): string {
  return image.getAttribute(STORED_SRC_ATTRIBUTE) ?? image.getAttribute("src") ?? "";
}

/** Whether the image's stored source is still held back. */
export function isHeldBack(image: Element): boolean {
  return image.hasAttribute(STORED_SRC_ATTRIBUTE);
}

/** Ends the hold-back once the image shows its signed source or cannot: its alt text comes back. */
export function endHoldBack(image: Element): void {
  image.removeAttribute(STORED_SRC_ATTRIBUTE);
  const alt = image.getAttribute(STORED_ALT_ATTRIBUTE);
  if (alt === null) return;
  image.setAttribute("alt", alt);
  image.removeAttribute(STORED_ALT_ATTRIBUTE);
}
