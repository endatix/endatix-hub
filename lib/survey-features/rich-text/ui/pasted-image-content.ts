import type Quill from "quill";
import Uploader from "quill/modules/uploader";
import type { StoreImage } from "./image-upload-context";
import { fileLabel } from "./image-label";

import { toast } from "sonner";
import { clipboardImageFiles, ClipboardImageError } from "./clipboard-image-files";

export const DROPPED_IMAGES_MESSAGE =
  "Some pasted images were left out: they could not be matched or are not a supported type. Paste them separately or choose an image file.";

/** Quill keeps the uploader's options protected; its own upload() filters by them. */
type ConfiguredUploader = { options: { mimetypes?: string[] } };

/** The image types Quill's uploader accepts unless an editor configures its own; the image settings file field uses them. */
export const IMAGE_TYPES: readonly string[] = Uploader.DEFAULTS.mimetypes;

/** The image types the editor's uploader accepts, as Quill's own uploader filters them. */
export function acceptsImage(editor: Quill, file: File) {
  const { mimetypes = [] } = (editor.uploader as unknown as ConfiguredUploader).options;
  return mimetypes.includes(file.type);
}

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
  const upload = uploadImages(images, attachments, { store, accepts: file => acceptsImage(editor, file) });
  return async (signal: AbortSignal) => {
    await upload(signal);
    return editor.clipboard.convert({ html: template.innerHTML }, formats);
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
  const matched = placements.filter(isMatched);
  if (matched.length === placements.length) return matched;
  placements.forEach(placement => { if (!isMatched(placement)) placement.image.remove(); });
  toast.error(DROPPED_IMAGES_MESSAGE);
  return matched;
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
      image.src = await store(file);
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
