/**
 * The natural size of an uploaded image, `<width>x<height>` in pixels, recorded when an author
 * uploads it so a page can reserve its box before it loads. Never the author's size: that is
 * `width`/`height` and the style.
 */
export const NATURAL_SIZE_ATTRIBUTE = "data-natural-size";

export type NaturalSize = { width: number; height: number };

/** A recorded natural size, or null when the value is not one. */
export function parseNaturalSize(
  value: string | null | undefined,
): NaturalSize | null {
  const match = /^(\d{1,5})x(\d{1,5})$/.exec(value ?? "");
  const [width, height] = [Number(match?.[1]), Number(match?.[2])];
  return width > 0 && height > 0 ? { width, height } : null;
}
