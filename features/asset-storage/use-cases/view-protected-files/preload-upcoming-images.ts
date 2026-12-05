import type { ClientStorageConfig } from "@endatix/storage-core";
import type {
  ItemValue,
  LocalizableString,
  PageModel,
  Question,
  SurveyModel,
} from "survey-core";
import { canonicalContentImage } from "../../utils";
import type { ReadImage } from "./project-rich-text-images";

type TextQuestion = Question & {
  visibleChoices?: ItemValue[];
  locHtml?: LocalizableString;
};

function questionTexts(
  question: TextQuestion,
): (LocalizableString | undefined)[] {
  return [
    question.locTitle,
    question.locDescription,
    question.locHtml,
    ...(question.visibleChoices ?? []).map((choice) => choice.locText),
  ];
}

function imageSources(html: string): string[] {
  const template = document.createElement("template");
  template.innerHTML = html;
  return [...template.content.querySelectorAll("img")].map(
    (image) => image.getAttribute("src") ?? "",
  );
}

/**
 * The image sources in the rendered rich text (titles, descriptions, choice labels, html) of the
 * current page and the next one. The current page counts too: with one question per page, its
 * later questions are still to come.
 */
export function upcomingImageSources(model: SurveyModel): string[] {
  if (model.state !== "running") return [];
  const pages: (PageModel | undefined)[] = [
    model.currentPage,
    model.visiblePages[model.currentPageNo + 1],
  ];
  const sources = pages
    .flatMap((page) => page?.questions ?? [])
    .flatMap((question) => questionTexts(question as TextQuestion))
    .flatMap((text) => (text ? imageSources(text.renderedHtml) : []));
  return [...new Set(sources)].filter(
    (src) => src.length > 0 && !src.startsWith("data:"),
  );
}

export interface ImagePreload {
  config: ClientStorageConfig | null;
  /** Signs a stored private image, exactly as the rich-text projector will sign it. */
  read: ReadImage;
  /** Starts loading a display URL into the browser's image cache. */
  load: (url: string) => void;
}

/**
 * Loads each source before it is shown, so it renders at its final size with no layout shift.
 * A stored private image is signed through `read` (the shared read queue); any other source is
 * loaded as it is. Preloading is best effort: a source that cannot be signed is skipped.
 */
export async function preloadImages(
  sources: readonly string[],
  { config, read, load }: ImagePreload,
): Promise<void> {
  const isPrivate = Boolean(config?.isEnabled && config.isPrivate);
  await Promise.all(
    sources.map(async (src) => {
      const signed =
        isPrivate && config && canonicalContentImage(src, config)
          ? await read(src).catch(() => null)
          : src;
      if (signed) load(signed);
    }),
  );
}
