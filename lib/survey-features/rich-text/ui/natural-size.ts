import { NATURAL_SIZE_ATTRIBUTE } from "../reserved-image-box";

/** An image file's natural size as `<width>x<height>`, or null when the browser cannot decode it. */
export async function naturalSizeOf(file: Blob): Promise<string | null> {
  if (typeof createImageBitmap !== "function") return null;
  try {
    const bitmap = await createImageBitmap(file);
    const size = `${bitmap.width}x${bitmap.height}`;
    bitmap.close();
    return size;
  } catch {
    return null;
  }
}

/** Records an uploaded image's natural size on its `<img>`, or clears a record that no longer applies. */
export function recordNaturalSize(image: HTMLImageElement, size: string | null): void {
  if (size) image.setAttribute(NATURAL_SIZE_ATTRIBUTE, size);
  else image.removeAttribute(NATURAL_SIZE_ATTRIBUTE);
}
