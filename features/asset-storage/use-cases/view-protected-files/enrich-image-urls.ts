import { isStorageHostUrl } from "@/features/asset-storage/utils";
import {
  claimImage,
  releaseImage,
  showProjection,
  storedImageSource,
} from "./image-src-projection";

type UrlResolverFn = (url: string) => string;

/** Owns the projections made through the asset-storage context's cached read URLs. */
const RESOLVER_PROJECTOR = {};

const StoragePresignDatasetMarker = {
  Managed: "storagePresignManaged",
  Pending: "storagePresignPending",
} as const;

/** StoragePresignedImage renders these and refreshes its own src. */
function isReactManagedStorageImage(img: HTMLImageElement): boolean {
  return (
    StoragePresignDatasetMarker.Managed in img.dataset ||
    img.closest("[data-storage-presign-pending]") !== null
  );
}

/**
 * Shows an image's stored source through `resolveStorageUrl`. A storage URL with no grant yet
 * has its src held back, so the browser never loads it unsigned.
 *
 * @returns true when the image's src changed
 */
function enrichImageElement(
  img: HTMLImageElement,
  resolveStorageUrl: UrlResolverFn,
  storageHostName?: string,
): boolean {
  if (!img || !resolveStorageUrl || isReactManagedStorageImage(img)) {
    return false;
  }

  const source = storedImageSource(img);
  const projection = source && claimImage(img, RESOLVER_PROJECTOR, source);
  if (!projection) return false;

  const resolved = resolveStorageUrl(source);
  if (resolved !== source) return showProjection(img, projection, resolved);
  if (isStorageHostUrl(source, storageHostName)) return showProjection(img, projection, "");

  releaseImage(img, RESOLVER_PROJECTOR);
  return false;
}

/** Shows every image under `container` through `resolveStorageUrl` (see {@link enrichImageElement}). */
function enrichImagesInContainer(
  container: HTMLElement | null,
  resolveStorageUrl: UrlResolverFn,
  storageHostName?: string,
): void {
  if (!container || !resolveStorageUrl) return;

  container.querySelectorAll("img").forEach((img) => {
    enrichImageElement(img, resolveStorageUrl, storageHostName);
  });
}

export { enrichImageElement, enrichImagesInContainer };
