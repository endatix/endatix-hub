import { isStorageHostUrl } from "@/features/asset-storage/utils";
import { RICH_TEXT_DISPLAY_SELECTOR } from "@/lib/survey-features/rich-text/rich-text-surfaces";
import { ImageSrcProjector, storedImageSource } from "./image-src-projection";

type UrlResolverFn = (url: string) => string;

/** Projects through the asset-storage context's cached read URLs. */
const projector = new ImageSrcProjector();

/** StoragePresignedImage refreshes its own src, and rich text has its own projector (project-rich-text-images). */
function isOwnedElsewhere(img: HTMLImageElement) {
  return (
    img.matches("[data-storage-presign-managed]") ||
    img.closest(`[data-storage-presign-pending], ${RICH_TEXT_DISPLAY_SELECTOR}`) !== null
  );
}

/**
 * Shows an image's stored source through `resolveStorageUrl`. A storage URL with no grant yet
 * has its src held back, so the browser never loads it unsigned.
 *
 * @returns true when the image's src changed to a display URL or was held back
 */
function enrichImageElement(
  img: HTMLImageElement,
  resolveStorageUrl: UrlResolverFn,
  storageHostName?: string,
): boolean {
  if (isOwnedElsewhere(img)) return false;

  const source = storedImageSource(img);
  if (!source) return false;

  const resolved = resolveStorageUrl(source);
  const holdBack = resolved === source && isStorageHostUrl(source, storageHostName);
  if (resolved === source && !holdBack) {
    projector.release(img);
    return false;
  }

  return projector.claim(img, source) !== null && projector.show(img, holdBack ? "" : resolved);
}

/** Shows every image under `container` through `resolveStorageUrl` (see {@link enrichImageElement}). */
function enrichImagesInContainer(
  container: HTMLElement | null,
  resolveStorageUrl: UrlResolverFn,
  storageHostName?: string,
): void {
  container?.querySelectorAll("img").forEach((img) => {
    enrichImageElement(img, resolveStorageUrl, storageHostName);
  });
}

export { enrichImageElement, enrichImagesInContainer };
