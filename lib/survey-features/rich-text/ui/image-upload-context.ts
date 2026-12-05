import { createContext } from "react";

/** A failed store whose message is safe to show the author. Any other rejection shows a generic line. */
export class StoreImageError extends Error {}

/**
 * `originalSize` stores the file as authored, without resizing (Diagnostics image conversion).
 * `storedBytes` receives the bytes storage kept, when they differ from the file (a resized copy).
 */
export type StoreImageOptions = { originalSize?: boolean; storedBytes?: (bytes: ArrayBuffer) => void };
export type StoreImage = (file: File, options?: StoreImageOptions) => Promise<string>;
export const ImageUploadContext = createContext<StoreImage | null>(null);
