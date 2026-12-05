/**
 * The one record of which survey images show a display URL in place of their stored source.
 * It stays off the DOM: Creator serializes innerHTML, so a marker attribute would reach stored markup.
 */
export interface ImageProjection {
  readonly owner: object;
  readonly source: string;
  /** The src written in place of the source: a signed URL, or "" while the src is held back. */
  display?: string;
}

const projections = new WeakMap<HTMLImageElement, ImageProjection>();

const srcOf = (image: HTMLImageElement) => image.getAttribute("src") ?? "";

function showsDisplay(image: HTMLImageElement, projection: ImageProjection) {
  return projection.display !== undefined && srcOf(image) === projection.display;
}

function isLive(image: HTMLImageElement, projection: ImageProjection) {
  return srcOf(image) === projection.source || showsDisplay(image, projection);
}

/** The stored source behind an image: its src, unless that src is a projected display URL. */
export function storedImageSource(image: HTMLImageElement): string {
  const projection = projections.get(image);
  return projection && showsDisplay(image, projection) ? projection.source : srcOf(image);
}

export function projectionOf(image: HTMLImageElement, owner: object): ImageProjection | undefined {
  const projection = projections.get(image);
  return projection?.owner === owner ? projection : undefined;
}

/** Starts a projection of `source`, or returns null while another projector owns the image. */
export function claimImage(image: HTMLImageElement, owner: object, source: string): ImageProjection | null {
  const current = projections.get(image);
  if (current && current.owner !== owner && isLive(image, current)) return null;
  const projection: ImageProjection = { owner, source };
  projections.set(image, projection);
  return projection;
}

export function isCurrentProjection(image: HTMLImageElement, projection: ImageProjection) {
  return projections.get(image) === projection;
}

/** Writes the display URL as the src ("" holds the src back). Returns whether the src changed. */
export function showProjection(image: HTMLImageElement, projection: ImageProjection, display: string) {
  projection.display = display;
  const changed = display ? srcOf(image) !== display : image.hasAttribute("src");
  if (!changed) return false;
  if (display) image.setAttribute("src", display);
  else image.removeAttribute("src");
  return true;
}

export function releaseImage(image: HTMLImageElement, owner: object) {
  if (projectionOf(image, owner)) projections.delete(image);
}

/** Puts the stored source back on every image under `root` that `owner` shows a signed URL on. */
export function restoreImageSources(root: Element, owner: object) {
  for (const image of root.querySelectorAll("img")) {
    const projection = projectionOf(image, owner);
    if (!projection) continue;
    if (projection.display && showsDisplay(image, projection)) image.setAttribute("src", projection.source);
    projections.delete(image);
  }
}
