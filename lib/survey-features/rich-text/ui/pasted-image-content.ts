import type Quill from "quill";
import type { StoreImage } from "./image-upload-context";

import { toast } from "sonner";
import { clipboardImageFiles, ClipboardImageError } from "./clipboard-image-files";

export const DROPPED_IMAGES_MESSAGE =
  "Some pasted images could not be matched and were left out. Paste them separately or choose an image file.";

/** Keep the clipboard's formatting and external links; replace only local image sources. */
export function pastedImageContent(
  editor: Quill,
  clipboard: DataTransfer,
  store: StoreImage,
) {
  const html = clipboard.getData("text/html");
  if (!html) return;
  const template = document.createElement("template");
  template.innerHTML = html;
  const images = Array.from(template.content.querySelectorAll<HTMLImageElement>("img[src]"))
    .filter(image => /^(data:image\/|cid:|blob:|file:)/i.test(image.src));
  if (!images.length) return;
  const attachments = Array.from(clipboard.files).filter(file => file.type.startsWith("image/"));
  const formats = editor.getFormat();
  const upload = uploadImages(images, attachments, store);
  return async (signal: AbortSignal) => {
    await upload(signal);
    return editor.clipboard.convert({ html: template.innerHTML }, formats);
  };
}

type Placement = { image: HTMLImageElement; file?: File };
type Matched = Required<Placement>;

/** Drop occurrences without a file from the pasted HTML; the author keeps the rest. */
async function matchedPlacements(images: HTMLImageElement[], attachments: File[]) {
  const placements = await clipboardImageFiles(images, attachments)
    .catch(() => { throw new ClipboardImageError(); });
  const matched = placements.filter((placement): placement is Matched => Boolean(placement.file));
  if (matched.length === placements.length) return matched;
  placements.forEach(({ image, file }) => { if (!file) image.remove(); });
  toast.error(DROPPED_IMAGES_MESSAGE);
  return matched;
}

function uploadImages(images: HTMLImageElement[], attachments: File[], store: StoreImage) {
  const files = matchedPlacements(images, attachments);
  let next = 0;
  return async (signal: AbortSignal) => {
    const placements = await files;
    while (next < placements.length) {
      signal.throwIfAborted();
      const { image, file } = placements[next];
      image.src = await store(file);
      next++;
    }
  };
}
