"use client";

import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import type { SurveyModel } from "survey-core";
import { RichTextImagePass } from "@/components/common/rich-text";
import {
  bindReservedImages,
  reserveImageBox,
} from "@/lib/survey-features/rich-text/reserved-image-box";
import type { RenderedImagePass } from "@/lib/survey-features/rich-text/rendered-image-pass";
import type { StorageReadRuntime } from "../infrastructure/fetch-storage-read-urls";
import {
  preloadImages,
  upcomingImageSources,
} from "../use-cases/view-protected-files/preload-upcoming-images";
import { holdBackStoredImage } from "../use-cases/view-protected-files/held-back-images";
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

/**
 * Loads each display URL once and keeps the image for the survey's lifetime, so the browser
 * neither cancels the download nor drops the decoded image before the page shows it.
 */
function imageLoader() {
  const images = new Map<string, HTMLImageElement>();
  return (url: string) => {
    if (images.has(url)) return;
    const image = new Image();
    image.src = url;
    images.set(url, image);
  };
}

/**
 * Preloads the rich-text images of the current and next page, so moving on shows them at their
 * final size instead of shifting the layout as each one arrives. It runs again on start (which
 * changes no page), on every page change and on every answer: an answer can change the next
 * page's choices (carried-forward or conditional choices). Each display URL loads once.
 */
function usePreloadUpcomingImages(
  model: SurveyModel | undefined,
  read: ReadImage,
) {
  const { config } = useAssetStorage();
  useEffect(() => {
    if (!model) return;
    const options = { config, read, load: imageLoader() };
    const preload = () =>
      void preloadImages(upcomingImageSources(model), options);
    preload();
    const events = [
      model.onStarted,
      model.onCurrentPageChanged,
      model.onValueChanged,
    ];
    events.forEach((event) => event.add(preload));
    return () => events.forEach((event) => event.remove(preload));
  }, [model, config, read]);
}

/**
 * Shows stored private rich-text images under `children` through the shared read queue. With
 * private storage, Hub `RichText` below it holds each stored image back until it is signed: a
 * placeholder of the recorded natural size keeps its box. With `preloadFrom`, it also preloads
 * the survey's upcoming rich-text images.
 */
export function RichTextImageDisplay({
  children,
  preloadFrom,
}: Readonly<{ children: ReactNode; preloadFrom?: SurveyModel }>) {
  const root = useRef<HTMLDivElement>(null);
  const { config } = useAssetStorage();
  const read = useReadImages();
  const holdBack = useStoredImageHoldBack();
  usePreloadUpcomingImages(preloadFrom, read);
  useEffect(() => {
    if (!root.current || !config?.isPrivate || !config.isEnabled) return;
    return bindRichTextImages(root.current, config, read);
  }, [config, read]);
  useEffect(() => (root.current ? bindReservedImages(root.current) : undefined), []);
  return (
    <div ref={root} style={{ display: "contents" }}>
      <RichTextImagePass pass={holdBack}>{children}</RichTextImagePass>
    </div>
  );
}

/** Holds each stored private image back until it is signed, so the browser never requests it unsigned. */
function useStoredImageHoldBack(): RenderedImagePass {
  const { config } = useAssetStorage();
  return useCallback(
    (image: HTMLImageElement) => {
      if (config) holdBackStoredImage(image, config);
    },
    [config],
  );
}

/**
 * The image pass for a respondent's survey (`useRichText`'s `renderImage`): each rich-text image
 * reserves its box until it loads, and a stored private image is held back until it is signed,
 * so the browser never requests it unsigned. Use it only where `RichTextImageDisplay` wraps the
 * survey, which signs and shows the held-back images.
 */
export function useRespondentImagePass(): RenderedImagePass {
  const holdBack = useStoredImageHoldBack();
  return useCallback(
    (image: HTMLImageElement) => {
      reserveImageBox(image);
      holdBack(image);
    },
    [holdBack],
  );
}
