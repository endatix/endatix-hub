import { createContext } from "react";
import type { StoreImage } from "../rich-text/ui/image-upload-context";

/** Stores an embedded image at its original size, for the Diagnostics image conversion. */
export const OriginalImageUploadContext = createContext<StoreImage | null>(null);
