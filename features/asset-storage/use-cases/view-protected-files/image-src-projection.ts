/** Kept off the DOM: Creator serializes innerHTML, so a marker attribute would reach stored markup. */
interface Projection {
  readonly owner: ImageSrcProjector;
  readonly source: string;
  /** The src written in place of the source: a signed URL, or "" or a placeholder while the source is held back. */
  display?: string;
  /** The display is a stand-in for a source not shown yet, never to be swapped back for the source. */
  heldBack?: boolean;
}

/** A projection a projector started, as its owner sees it. */
export type ImageProjection = Readonly<Pick<Projection, "source" | "display" | "heldBack">>;

const projections = new WeakMap<HTMLImageElement, Projection>();

const srcOf = (image: HTMLImageElement) => image.getAttribute("src") ?? "";

function showsDisplay(image: HTMLImageElement, projection: Projection) {
  return projection.display !== undefined && srcOf(image) === projection.display;
}

/** The stored source behind an image: its src, unless that src is a projected display URL. */
export function storedImageSource(image: HTMLImageElement): string {
  const projection = projections.get(image);
  return projection && showsDisplay(image, projection) ? projection.source : srcOf(image);
}

/** One projector's view of the registry: it changes only the projections it started. */
export class ImageSrcProjector {
  /** Starts projecting `source`, or returns null while another projector owns the image. */
  claim(image: HTMLImageElement, source: string): ImageProjection | null {
    const current = projections.get(image);
    const live = current && (srcOf(image) === current.source || showsDisplay(image, current));
    if (current && current.owner !== this && live) return null;
    const projection: Projection = { owner: this, source };
    projections.set(image, projection);
    return projection;
  }

  /** This projector's projection on the image, if it has one. */
  current(image: HTMLImageElement): ImageProjection | undefined {
    return this.own(image);
  }

  /** The projection is still this image's, and the image still shows its source, or what holds it back. */
  isPending(image: HTMLImageElement, projection: ImageProjection): boolean {
    const own = projections.get(image);
    if (own !== projection) return false;
    return srcOf(image) === projection.source || Boolean(own.heldBack && showsDisplay(image, own));
  }

  /** Writes the display URL as the src. Returns whether the src changed. */
  show(image: HTMLImageElement, display: string): boolean {
    return this.write(image, display);
  }

  /**
   * Removes the src, or writes `placeholder` (a `data:` stand-in), until a display URL is known,
   * so the browser never loads the source unsigned.
   */
  holdBack(image: HTMLImageElement, placeholder = ""): boolean {
    return this.write(image, placeholder, true);
  }

  private write(image: HTMLImageElement, display: string, heldBack = false) {
    const projection = this.own(image);
    if (!projection) return false;
    projection.display = display;
    projection.heldBack = heldBack;
    const changed = display ? srcOf(image) !== display : image.hasAttribute("src");
    if (!changed) return false;
    if (display) image.setAttribute("src", display);
    else image.removeAttribute("src");
    return true;
  }

  /** Ends the projection, putting the source back if a display URL replaced it. */
  release(image: HTMLImageElement): void {
    const projection = this.own(image);
    if (!projection) return;
    if (projection.display && !projection.heldBack && showsDisplay(image, projection)) image.setAttribute("src", projection.source);
    projections.delete(image);
  }

  /** Releases every projection of this projector under `root`; a held-back src stays held back. */
  restoreUnder(root: Element): void {
    for (const image of root.querySelectorAll("img")) this.release(image);
  }

  private own(image: HTMLImageElement) {
    const projection = projections.get(image);
    return projection?.owner === this ? projection : undefined;
  }
}
