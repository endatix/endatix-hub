import { NATURAL_SIZE_ATTRIBUTE } from "@/lib/utils/natural-size";
import type { StoreImage } from "./image-upload-context";

type Size = { width: number; height: number };

/** Bytes from the start of a file that hold its size: a JPEG's EXIF block can precede its frame header. */
const HEADER_BYTES = 512 * 1024;

function pngSize(bytes: DataView): Size | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.byteLength < 24 || signature.some((byte, i) => bytes.getUint8(i) !== byte)) return null;
  return { width: bytes.getUint32(16), height: bytes.getUint32(20) };
}

/** The EXIF orientation in an APP1 segment starting at `start` (its payload after the length), or null when it holds none (XMP). */
function exifOrientation(bytes: DataView, start: number): number | null {
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0];
  if (exif.some((byte, i) => bytes.getUint8(start + i) !== byte)) return null;
  const tiff = start + 6;
  const little = bytes.getUint16(tiff) === 0x4949;
  const ifd = tiff + bytes.getUint32(tiff + 4, little);
  const entries = bytes.getUint16(ifd, little);
  for (let entry = ifd + 2; entry < ifd + 2 + entries * 12; entry += 12) {
    if (bytes.getUint16(entry, little) === 0x0112) return bytes.getUint16(entry + 8, little);
  }
  return 1;
}

const isFrameHeader = (marker: number) => marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);

/** A JPEG's frame size, as shown: EXIF orientations 5 to 8 turn the image a quarter, as browsers do. */
function jpegSize(bytes: DataView): Size | null {
  if (bytes.byteLength < 4 || bytes.getUint16(0) !== 0xffd8) return null;
  let orientation = 1;
  for (let at = 2; at + 9 < bytes.byteLength; at += 2 + bytes.getUint16(at + 2)) {
    if (bytes.getUint8(at) !== 0xff) return null;
    const marker = bytes.getUint8(at + 1);
    if (marker === 0xe1) orientation = exifOrientation(bytes, at + 4) ?? orientation;
    if (!isFrameHeader(marker)) continue;
    const size = { height: bytes.getUint16(at + 5), width: bytes.getUint16(at + 7) };
    return orientation >= 5 ? { width: size.height, height: size.width } : size;
  }
  return null;
}

/**
 * An uploaded PNG or JPEG's natural size as `<width>x<height>`, read from its header, or null when
 * the header cannot be read. No pixel is decoded: a phone photo's bitmap is hundreds of megabytes.
 */
export async function naturalSizeOf(file: Blob): Promise<string | null> {
  try {
    const bytes = new DataView(await file.slice(0, HEADER_BYTES).arrayBuffer());
    const size = pngSize(bytes) ?? jpegSize(bytes);
    return size && size.width > 0 && size.height > 0 ? `${size.width}x${size.height}` : null;
  } catch {
    return null;
  }
}

/**
 * Stores `file` and reads the natural size of the bytes storage kept: a resized copy when the
 * store reports one (`storedBytes`), else the file as authored.
 */
export async function storeWithNaturalSize(store: StoreImage, file: File): Promise<[url: string, size: string | null]> {
  let stored: Blob = file;
  const url = await store(file, { storedBytes: (bytes) => { stored = new Blob([bytes]); } });
  return [url, await naturalSizeOf(stored)];
}

/** Records an uploaded image's natural size on its `<img>`, or clears a record that no longer applies. */
export function recordNaturalSize(image: HTMLImageElement, size: string | null): void {
  if (size) image.setAttribute(NATURAL_SIZE_ATTRIBUTE, size);
  else image.removeAttribute(NATURAL_SIZE_ATTRIBUTE);
}
