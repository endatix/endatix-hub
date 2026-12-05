"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import type { SurveyModel } from "survey-core";
import type { StorageReadRuntime } from "../infrastructure/fetch-storage-read-urls";
import {
  preloadImages,
  upcomingImageSources,
} from "../use-cases/view-protected-files/preload-upcoming-images";
import {
  bindRichTextImages,
  type ReadImage,
} from "../use-cases/view-protected-files/project-rich-text-images";
import {
  useAssetStorage,
  type AssetStorageContextValue,
} from "./asset-storage.context";
import { useStorageReadRuntime } from "./use-storage-read-runtime";

function readImages(
  runtime: () => StorageReadRuntime | null,
  enqueue: AssetStorageContextValue["enqueuePrivateReadUrls"],
): ReadImage {
  return async (src) =>
    (await enqueue([src], runtime(), "richTextImages")).get(src) ?? null;
}

/** One reader per runtime, so the display and the preload sign through the same grants. */
function useReadImages(): ReadImage {
  const { enqueuePrivateReadUrls } = useAssetStorage();
  const runtime = useStorageReadRuntime();
  return useMemo(
    () => readImages(runtime, enqueuePrivateReadUrls),
    [runtime, enqueuePrivateReadUrls],
  );
}

function loadImage(url: string) {
  new Image().src = url;
}

/**
 * Preloads the rich-text images of the current and next page whenever the page changes, so
 * moving on shows them at their final size instead of shifting the layout as each one arrives.
 */
function usePreloadUpcomingImages(
  model: SurveyModel | undefined,
  read: ReadImage,
) {
  const { config } = useAssetStorage();
  useEffect(() => {
    if (!model) return;
    const preload = () =>
      void preloadImages(upcomingImageSources(model), {
        config,
        read,
        load: loadImage,
      });
    preload();
    model.onCurrentPageChanged.add(preload);
    return () => model.onCurrentPageChanged.remove(preload);
  }, [model, config, read]);
}

/**
 * Shows stored private rich-text images under `children` through the shared read queue. With
 * `preloadFrom`, it also preloads the survey's upcoming rich-text images.
 */
export function RichTextImageDisplay({
  children,
  preloadFrom,
}: Readonly<{ children: ReactNode; preloadFrom?: SurveyModel }>) {
  const root = useRef<HTMLDivElement>(null);
  const { config } = useAssetStorage();
  const read = useReadImages();
  usePreloadUpcomingImages(preloadFrom, read);
  useEffect(() => {
    if (!root.current || !config?.isPrivate || !config.isEnabled) return;
    return bindRichTextImages(root.current, config, read);
  }, [config, read]);
  return (
    <div ref={root} style={{ display: "contents" }}>
      {children}
    </div>
  );
}
