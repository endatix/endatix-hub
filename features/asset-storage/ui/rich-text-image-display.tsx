"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { StorageReadRuntime } from "../infrastructure/fetch-storage-read-urls";
import {
  bindRichTextImages,
  type ReadImage,
} from "../use-cases/view-protected-files/project-rich-text-images";
import {
  useAssetStorage,
  type AssetStorageContextValue,
} from "./asset-storage.context";
import { useStorageReadRuntime } from "./use-storage-read-runtime";

/** Rich-text images ask by their own request type, so their grants stay apart from file reads. */
function readImages(
  runtime: () => StorageReadRuntime | null,
  enqueue: AssetStorageContextValue["enqueuePrivateReadUrls"],
): ReadImage {
  return async (src) =>
    (await enqueue([src], runtime(), "richTextImages")).get(src) ?? null;
}

export function RichTextImageDisplay({
  children,
}: Readonly<{ children: ReactNode }>) {
  const root = useRef<HTMLDivElement>(null);
  const { config, enqueuePrivateReadUrls } = useAssetStorage();
  const runtime = useStorageReadRuntime();
  useEffect(() => {
    if (!root.current || !config?.isPrivate || !config.isEnabled) return;
    return bindRichTextImages(
      root.current,
      config,
      readImages(runtime, enqueuePrivateReadUrls),
    );
  }, [config, runtime, enqueuePrivateReadUrls]);
  return (
    <div ref={root} style={{ display: "contents" }}>
      {children}
    </div>
  );
}
