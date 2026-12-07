import sharp, { type Sharp } from "sharp";

const DEFAULT_IMAGE_WIDTH = 800;
const SVG_CONTENT_TYPE = "image/svg+xml";
const RESIZE_TIMEOUT_SECONDS = 7;
/** sharp's AVIF quality runs lower than WebP's for the same look: 50 vs 80. */
const AVIF_QUALITY_RATIO = 50 / 80;
const AVIF_EFFORT = 3;

/**
 * Parses a boolean env var: only "true" (case-insensitive) is true; everything else is false.
 */
function parseBooleanEnv(value: string | undefined): boolean {
  if (value === undefined || value === "") return false;
  return value.trim().toLowerCase() === "true";
}

function isResizableImageContentType(contentType: string): boolean {
  const normalized = contentType.trim().toLowerCase();
  return normalized.startsWith("image/") && normalized !== SVG_CONTENT_TYPE;
}

type ImageConfig = {
  isResizeEnabled: boolean;
  defaultResizeWidth: number;
};

const IMAGE_SERVICE_CONFIG: ImageConfig = Object.freeze({
  isResizeEnabled: parseBooleanEnv(process.env.RESIZE_IMAGES),
  defaultResizeWidth: (() => {
    const width = process.env.RESIZE_IMAGES_WIDTH;
    if (!width) return DEFAULT_IMAGE_WIDTH;
    const parsedWidth = Number.parseInt(width, 10);
    if (Number.isNaN(parsedWidth)) {
      throw new TypeError("RESIZE_IMAGES_WIDTH must be a valid number");
    }
    return parsedWidth;
  })(),
});

/** Keeps the upload's format; a type without a case keeps sharp's default encoder for its input. */
function encodeAs(transformer: Sharp, contentType: string, quality: number) {
  switch (contentType.trim().toLowerCase()) {
    case "image/avif":
      return transformer.avif({
        quality: Math.max(Math.round(quality * AVIF_QUALITY_RATIO), 1),
        effort: AVIF_EFFORT,
      });
    case "image/webp":
      return transformer.webp({ quality });
    case "image/png":
      return transformer.png({ quality });
    case "image/jpeg":
      return transformer.jpeg({ quality, mozjpeg: true });
    default:
      return transformer;
  }
}

type ResizeOptions = { contentType: string; quality: number; width: number };

/** Applies the EXIF orientation, then scales down to `width` (never up) and re-encodes. */
function resizeToWidth(
  imageBuffer: Buffer,
  { contentType, quality, width }: ResizeOptions,
): Promise<Buffer> {
  const transformer = sharp(imageBuffer)
    .timeout({ seconds: RESIZE_TIMEOUT_SECONDS })
    .rotate()
    .resize(width, undefined, { withoutEnlargement: true });
  return encodeAs(transformer, contentType, quality).toBuffer();
}

/**
 * Optimizes an image by resizing and compressing it
 * @param imageBuffer - The buffer containing the image data
 * @param contentType - The MIME type of the image (e.g., 'image/jpeg', 'image/png')
 * @param quality - The quality of the output image (1-100), defaults to 80
 * @param width - The target width to resize the image to, defaults to value from environment or DEFAULT_IMAGE_WIDTH. Note if the image has a smaller width than the target width, it will not be resized.
 * @returns A Promise resolving to the optimized image buffer
 */
async function optimizeImageSize(
  imageBuffer: Buffer,
  contentType: string,
  quality: number = 80,
  width?: number,
): Promise<Buffer> {
  if (!contentType) {
    throw new Error("contentType is not provided");
  }

  if (!imageBuffer) {
    throw new Error("imageBuffer is not provided");
  }

  const shouldResize =
    IMAGE_SERVICE_CONFIG.isResizeEnabled &&
    isResizableImageContentType(contentType);
  if (!shouldResize) {
    return imageBuffer;
  }

  const STEP_IMAGE_RESIZE_START = performance.now();

  const optimizedImageBuffer = await resizeToWidth(imageBuffer, {
    contentType,
    quality,
    width: width ?? IMAGE_SERVICE_CONFIG.defaultResizeWidth,
  });

  const STEP_IMAGE_RESIZE_END = performance.now();
  console.log(
    `⏱️ Image resize took ${STEP_IMAGE_RESIZE_END - STEP_IMAGE_RESIZE_START}ms`,
  );

  return optimizedImageBuffer;
}

export { IMAGE_SERVICE_CONFIG, optimizeImageSize, type ImageConfig };
