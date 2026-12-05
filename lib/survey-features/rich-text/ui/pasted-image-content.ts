import type { StoreImage } from "./image-upload-context";
import { fileLabel } from "./image-label";

import { toast } from "sonner";
import { htmlSanitizer } from "@/lib/utils/html-sanitizer";
import { clipboardImageFiles, ClipboardImageError } from "./clipboard-image-files";
import { naturalSizeOf, recordNaturalSize } from "./natural-size";

export const DROPPED_IMAGES_MESSAGE =
  "Some pasted images were left out: they could not be matched or are not a supported type. Paste them separately or choose an image file.";

/** The image types the editor accepts by paste, drop or file pick; the image settings file field uses them too. */
export const IMAGE_TYPES: readonly string[] = ["image/png", "image/jpeg"];

export function acceptsImage(file: File) {
  return IMAGE_TYPES.includes(file.type);
}

/** Keep the clipboard's formatting and external links; replace only local image sources. */
export function pastedImageContent(
  clipboard: DataTransfer,
  store: StoreImage,
) {
  const html = htmlSanitizer.sanitize(clipboard.getData("text/html"), htmlSanitizer.presets.clipboard);
  if (!html) return;
  // Sanitized, then parsed as an inert document: no script runs and no image loads.
  const pasted = new DOMParser().parseFromString(html, "text/html").body;
  const images = Array.from(pasted.querySelectorAll<HTMLImageElement>("img[src]"))
    .filter(image => /^(data:image\/|cid:|blob:|file:)/i.test(image.src));
  if (!images.length) return;
  const attachments = Array.from(clipboard.files).filter(file => file.type.startsWith("image/"));
  const upload = uploadImages(images, attachments, { store, accepts: acceptsImage });
  return async (signal: AbortSignal) => {
    await upload(signal);
    const content = document.createElement("template");
    content.innerHTML = pasted.innerHTML;
    return content;
  };
}

type Placement = { image: HTMLImageElement; file?: File };
type Matched = Required<Placement>;
type Accepts = (file: File) => boolean;

async function dropUnmatchedImages(images: HTMLImageElement[], attachments: File[], accepts: Accepts) {
  const placements = await clipboardImageFiles(images, attachments)
    .catch(() => { throw new ClipboardImageError(); });
  const isMatched = (placement: Placement): placement is Matched =>
    Boolean(placement.file && accepts(placement.file));
  const unmatched = placements.filter(placement => !isMatched(placement));
  if (unmatched.length) dropImages(unmatched);
  return placements.filter(isMatched);
}

function dropImages(placements: Placement[]) {
  placements.forEach(({ image }) => image.remove());
  toast.error(DROPPED_IMAGES_MESSAGE);
}

function uploadImages(
  images: HTMLImageElement[],
  attachments: File[],
  { store, accepts }: { store: StoreImage; accepts: Accepts },
) {
  const files = dropUnmatchedImages(images, attachments, accepts);
  let next = 0;
  return async (signal: AbortSignal) => {
    const placements = await files;
    while (next < placements.length) {
      signal.throwIfAborted();
      const { image, file } = placements[next];
      const [url, size] = await Promise.all([store(file), naturalSizeOf(file)]); // NOSONAR(typescript:S9382): one upload at a time, so storage is not hit all at once and Retry resumes at the failed image.
      image.src = url;
      recordNaturalSize(image, size);
      labelPastedImage(image, file);
      next++;
    }
  };
}

function labelPastedImage(image: HTMLImageElement, file: File) {
  const label = fileLabel(file.name);
  if (!label) return;
  image.dataset.imageLabel = label;
  if (!image.hasAttribute("alt")) image.alt = label;
}
