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

type Loaded = Awaited<ReturnType<typeof inlineFile>>;
type Attachment = { file: File; bytes: Uint8Array };

/** Reads, concurrently, only the attachments whose size matches some inline image. */
async function readCandidates(files: File[], loaded: (Loaded | undefined)[]) {
  const sizes = new Set(loaded.map(image => image?.bytes.length));
  const candidates = files.filter(file => sizes.has(file.size));
  return Promise.all(candidates.map(async file => ({ file, bytes: new Uint8Array(await file.arrayBuffer()) })));
}

function takeInlineAttachment(remaining: File[], candidates: Attachment[], bytes: Uint8Array) {
  const found = candidates.find(({ file, bytes: attached }) =>
    remaining.includes(file) && attached.length === bytes.length && bytes.every((byte, i) => attached[i] === byte));
  if (found) remaining.splice(remaining.indexOf(found.file), 1);
  return found?.file;
}

const pastedFileName = (type: string) => `paste.${type.split("/")[1]}`;

/** Loads the inline images concurrently, then matches them to attachments in paste order. */
async function inlineImageFiles(images: HTMLImageElement[], remaining: File[]) {
  const inlineImages = images.filter(image => /^data:image\//i.test(image.src));
  const loaded = await Promise.all(inlineImages.map(image => inlineFile(image.src).catch(() => undefined)));
  const candidates = await readCandidates(remaining, loaded);
  return new Map(inlineImages.map((image, index) => {
    const source = loaded[index];
    if (!source) return [image, undefined];
    const attachment = takeInlineAttachment(remaining, candidates, source.bytes);
    return [image, new File([source.bytes], attachment?.name ?? pastedFileName(source.type), { type: source.type })];
  }));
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
