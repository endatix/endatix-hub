export class ClipboardImageError extends Error {
  constructor() {
    super("Could not match the pasted images. Paste them separately or choose an image file.");
  }
}

async function inlineFile(source: string) {
  const response = await fetch(source);
  const type = response.headers.get("content-type") ?? "image/png";
  const bytes = new Uint8Array(await response.arrayBuffer());
  return { type, bytes };
}

async function takeInlineAttachment(files: File[], bytes: Uint8Array) {
  for (const [index, file] of files.entries()) {
    if (file.size !== bytes.length) continue;
    const attached = new Uint8Array(await file.arrayBuffer());
    if (bytes.every((byte, i) => attached[i] === byte)) return files.splice(index, 1)[0];
  }
}

/** A data: image as a file, named after its redundant attachment; none when its bytes cannot be read. */
async function inlineImageFile(source: string, remaining: File[]) {
  const loaded = await inlineFile(source).catch(() => undefined);
  if (!loaded) return undefined;
  const { bytes, type } = loaded;
  const attachment = await takeInlineAttachment(remaining, bytes);
  return new File([bytes], attachment?.name ?? `paste.${type.split("/")[1]}`, { type });
}

async function inlineImageFiles(images: HTMLImageElement[], remaining: File[]) {
  const inline = new Map<HTMLImageElement, File | undefined>();
  for (const image of images) {
    if (/^data:image\//i.test(image.src)) inline.set(image, await inlineImageFile(image.src, remaining));
  }
  return inline;
}

/** Clipboard File has no Content-ID. Match redundant inline bytes first; the
 * remaining file-backed occurrences use the browser's existing file order.
 * When their count differs, file-backed occurrences get no file; nor does an
 * unreadable data: image. */
export async function clipboardImageFiles(images: HTMLImageElement[], attachments: File[]) {
  const remaining = [...attachments];
  const inline = await inlineImageFiles(images, remaining);
  const matched = remaining.length === images.length - inline.size;
  let index = 0;
  const fileBacked = () => (matched ? remaining[index++] : undefined);
  return images.map(image => ({
    image,
    file: inline.has(image) ? inline.get(image) : fileBacked(),
  }));
}
