import { expect, type APIRequestContext, type Page } from "@playwright/test";
import sharp from "sharp";

/** A stored image as the Creator records it: the canonical storage URL and its natural size. */
export type StoredImage = { src: string; size: string };

/** The item a stored image belongs to: the storage folder the Hub grants uploads in. */
export type StorageItem = { itemId: string; itemType: "form" | "template" };

type Box = { w: number; h: number; x: number; y: number };

/**
 * The host name of the Hub's private content storage (`E2E_STORAGE_HOST`). The Hub's rich text drops a
 * localhost or IP image host, so stored-image specs need a named host and skip without one.
 */
export function storageHost(): string | undefined {
  return process.env.E2E_STORAGE_HOST?.trim() || undefined;
}

/**
 * Chromium options that resolve the storage host to 127.0.0.1 when `E2E_STORAGE_LOOPBACK=1`, for a local
 * stack whose storage name no DNS knows.
 */
export function storageLaunchOptions(): { args?: string[] } {
  const host = storageHost();
  return host && process.env.E2E_STORAGE_LOOPBACK === "1"
    ? { args: [`--host-resolver-rules=MAP ${host} 127.0.0.1`] }
    : {};
}

/** The `<img>` the Creator stores for an uploaded image, as in a choice label. */
export function storedImageMarkup(image: StoredImage, alt = "Brand"): string {
  return `<img src="${image.src}" alt="${alt}" data-natural-size="${image.size}" style="width:100%; max-width:100px; height:auto;">`;
}

/** A test image to store: its natural size and the hue that tells it apart. */
export type ImageSpec = { size: readonly [number, number]; hue: number };

type UploadGrant = {
  url?: string;
  headers?: Record<string, string>;
  error?: string;
};

/**
 * Uploads a JPEG through the Hub's content upload grant, as the Creator does, from a signed-in context.
 * Returns the canonical URL: the grant's URL without its signature.
 */
export async function uploadStoredImage(
  request: APIRequestContext,
  item: StorageItem,
  { size: [width, height], hue }: ImageSpec,
): Promise<StoredImage> {
  const fileName = `e2e-${width}x${height}-${hue}.jpeg`;
  const grant = await uploadGrant(request, item, fileName);
  const body = await sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: hue, g: 120, b: 255 - hue },
    },
  })
    .jpeg()
    .toBuffer();
  const put = await request.put(grant.url, {
    headers: grant.headers,
    data: body,
  });
  expect(put.ok(), `stored image upload (${put.status()})`).toBe(true);
  return { src: grant.url.split("?")[0], size: `${width}x${height}` };
}

async function uploadGrant(
  request: APIRequestContext,
  item: StorageItem,
  fileName: string,
) {
  const grant = await request.post("/api/hub/v0/storage/content/upload-urls", {
    data: {
      ...item,
      fileNames: [fileName],
      fileTypes: { [fileName]: "image/jpeg" },
    },
  });
  expect(grant.ok(), `content upload grant (${grant.status()})`).toBe(true);
  const entry = (await grant.json()).uploads?.[fileName] as
    | UploadGrant
    | undefined;
  if (!entry?.url)
    throw new Error(
      `No upload URL for ${fileName}: ${entry?.error ?? "missing"}`,
    );
  return { url: entry.url, headers: entry.headers };
}

/**
 * The stored-image contract on one surface, opened by `open` with every storage read held: no unsigned
 * read, every stored image loaded at a signed URL, and each image's box the same while pending as once
 * loaded (1 px is rounding). A stored image is an `<img>` inside `scope` whose `src` or held-back
 * `data-stored-src` is on the storage host. Fewer than `expected` held reads or rendered images fails,
 * so a surface that requests nothing never passes.
 */
export async function expectSignedStableImages(
  page: Page,
  { open, scope, expected }: Surface,
): Promise<void> {
  const host = storageHost();
  if (!host) throw new Error("Set E2E_STORAGE_HOST.");
  const unsigned = watchUnsignedReads(page, host);
  const reads = await holdStorageReads(page, host);

  await open();
  const pending = await heldBoxes(page, reads.held, { host, scope, expected });
  const unsignedPending = unsigned.length;
  expect.soft(unsigned, "unsigned storage requests while pending").toEqual([]);

  reads.release();
  const loaded = await loadedBoxes(page, { host, scope, expected });
  const changes = boxChanges(pending, loaded);
  expect.soft(changes, "stored image boxes that changed on load").toEqual([]);
  const late = unsigned.slice(unsignedPending);
  expect(late, "unsigned storage requests after release").toEqual([]);
}

type Surface = {
  open: () => Promise<unknown>;
  scope: string;
  expected: number;
};
type Where = { host: string; scope: string; expected: number };

/** The stored images' boxes once `expected` reads are held and `expected` images are in `scope`. */
async function heldBoxes(
  page: Page,
  held: () => number,
  { host, scope, expected }: Where,
) {
  const reads = `${expected} held stored-image reads`;
  await expect.poll(held, { message: reads }).toBeGreaterThanOrEqual(expected);
  const count = async () => (await storedBoxes(page, scope, host)).length;
  await expect
    .poll(count, { message: `${expected} stored images in ${scope}` })
    .toBe(expected);
  await nextFrames(page);
  return storedBoxes(page, scope, host);
}

/** The stored images' boxes once every one has loaded at a signed URL. */
async function loadedBoxes(page: Page, { host, scope, expected }: Where) {
  const loaded = () => signedLoaded(page, scope, host);
  await expect
    .poll(loaded, { message: "stored images loaded at a signed URL" })
    .toBe(expected);
  await nextFrames(page);
  return storedBoxes(page, scope, host);
}

/** The paths of the requests to the storage host (images, fetches, any kind) that carry no signature. */
function watchUnsignedReads(page: Page, host: string): string[] {
  const unsigned: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.hostname === host && !url.searchParams.has("X-Amz-Signature"))
      unsigned.push(url.pathname);
  });
  return unsigned;
}

/** Holds every request to the storage host until `release()`; `held()` counts them. */
async function holdStorageReads(page: Page, host: string) {
  let held = 0;
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.hostname === host,
    async (route) => {
      held++;
      await released;
      await route.continue();
    },
  );
  return { held: () => held, release };
}

function boxChanges(pending: Box[], loaded: Box[]): string[] {
  if (pending.length !== loaded.length)
    return [`${pending.length} boxes pending, ${loaded.length} loaded`];
  const text = ({ w, h, x, y }: Box) => `${w}x${h} at ${x},${y}`;
  const moved = (a: Box, b: Box) =>
    (["w", "h", "x", "y"] as const).some(
      (key) => Math.abs(a[key] - b[key]) > 1,
    );
  return pending.flatMap((box, i) =>
    moved(box, loaded[i]) ? [`${text(box)} -> ${text(loaded[i])}`] : [],
  );
}

function storedBoxes(page: Page, scope: string, host: string): Promise<Box[]> {
  return page.evaluate(
    ({ scope, host }) => {
      const onStorage = (value: string | null) => {
        try {
          return value !== null && new URL(value).hostname === host;
        } catch {
          return false;
        }
      };
      return [...document.querySelectorAll(`${scope} img`)]
        .filter(
          (image) =>
            onStorage(image.getAttribute("src")) ||
            onStorage(image.getAttribute("data-stored-src")),
        )
        .map((image) => {
          const box = image.getBoundingClientRect();
          return {
            w: Math.round(box.width),
            h: Math.round(box.height),
            x: Math.round(box.x),
            y: Math.round(box.y),
          };
        });
    },
    { scope, host },
  );
}

function signedLoaded(
  page: Page,
  scope: string,
  host: string,
): Promise<number> {
  return page.evaluate(
    ({ scope, host }) =>
      [...document.querySelectorAll<HTMLImageElement>(`${scope} img`)].filter(
        (image) => {
          const url = new URL(
            image.currentSrc || image.src || "about:blank",
            location.href,
          );
          return (
            url.hostname === host &&
            url.searchParams.has("X-Amz-Signature") &&
            image.complete &&
            image.naturalWidth > 0
          );
        },
      ).length,
    { scope, host },
  );
}

/** Two animation frames: layout from the last change has been applied. */
function nextFrames(page: Page): Promise<void> {
  return page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}
