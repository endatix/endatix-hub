import { createContext } from "react";

/** A failed store whose message is safe to show the author. Any other rejection shows a generic line. */
export class StoreImageError extends Error {}

export type StoreImage = (file: File) => Promise<string>;
export const ImageUploadContext = createContext<StoreImage | null>(null);
export const OriginalImageUploadContext = createContext<StoreImage | null>(null);
