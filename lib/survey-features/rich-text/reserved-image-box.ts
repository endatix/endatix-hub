/**
 * The natural size of an uploaded image, `<width>x<height>` in pixels, recorded when an author
 * uploads it so a page can reserve its box before it loads. Never the author's size: that is
 * `width`/`height` and the style.
 */
export const NATURAL_SIZE_ATTRIBUTE = "data-natural-size";

/** A rich-text image whose box is reserved until it loads; the public form paints it as a skeleton. */
export const PENDING_IMAGE_CLASS = "rich-text-image-pending";

const RATIO = "--rich-text-image-ratio";
const WIDTH = "--rich-text-image-width";

type NaturalSize = { width: number; height: number };

function naturalSize(image: HTMLImageElement): NaturalSize | null {
  const match = /^(\d{1,5})x(\d{1,5})$/.exec(image.getAttribute(NATURAL_SIZE_ATTRIBUTE) ?? "");
  const [width, height] = [Number(match?.[1]), Number(match?.[2])];
  return width > 0 && height > 0 ? { width, height } : null;
}

/** Sized by the author as the loaded image would be: a width, a height other than auto, or density candidates. */
function hasOwnWidth(image: HTMLImageElement) {
  const { width, height } = image.style;
  return ["width", "height", "srcset"].some(name => image.hasAttribute(name)) ||
    Boolean(width) || Boolean(height && height !== "auto");
}

/**
 * Reserves the box an unsized image takes once it loads: its proportions, and its natural width
 * when the author set no size. The reservation lives on a class and custom properties, so it
 * ends on load without touching the author's style. Returns whether the image is reserved.
 */
export function reserveImageBox(image: HTMLImageElement): boolean {
  const size = naturalSize(image);
  if (!size || (image.hasAttribute("width") && image.hasAttribute("height"))) return false;
  image.classList.add(PENDING_IMAGE_CLASS);
  image.style.setProperty(RATIO, `${size.width} / ${size.height}`);
  if (!hasOwnWidth(image)) image.style.setProperty(WIDTH, `${size.width}px`);
  return true;
}

/** Ends the reservation: the image takes the box its own markup gives it. */
export function releaseImageBox(image: HTMLImageElement): void {
  if (!image.classList.contains(PENDING_IMAGE_CLASS)) return;
  image.classList.remove(PENDING_IMAGE_CLASS);
  image.style.removeProperty(RATIO);
  image.style.removeProperty(WIDTH);
}

/** Releases each reserved image under `container` once it loads or fails, until the returned function runs. */
export function bindReservedImages(container: Element): () => void {
  const settle = (event: Event) => {
    if (event.target instanceof HTMLImageElement) releaseImageBox(event.target);
  };
  // load and error do not bubble, so listen while they travel down.
  container.addEventListener("load", settle, true);
  container.addEventListener("error", settle, true);
  return () => {
    container.removeEventListener("load", settle, true);
    container.removeEventListener("error", settle, true);
  };
}
