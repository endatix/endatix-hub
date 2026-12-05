import type { ClientStorageConfig } from "@endatix/storage-core";
import type {
  IElement,
  ItemValue,
  LocalizableString,
  PageModel,
  PanelModelBase,
  Question,
  SurveyModel,
} from "survey-core";
import { canonicalContentImage } from "../../utils";
import { storedImageSrc } from "./held-back-images";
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

/** A page's or panel's own title and description, then every element in it, nested panels too. */
function containerTexts(
  container: PanelModelBase,
): (LocalizableString | undefined)[] {
  return [
    container.locTitle,
    container.locDescription,
    ...container.elements.flatMap((element) => elementTexts(element)),
  ];
}

function elementTexts(element: IElement): (LocalizableString | undefined)[] {
  return element.isPanel
    ? containerTexts(element as unknown as PanelModelBase)
    : questionTexts(element as TextQuestion);
}

function imageSources(html: string): string[] {
  const template = document.createElement("template");
  template.innerHTML = html;
  return [...template.content.querySelectorAll("img")].map((image) => storedImageSrc(image));
}

/**
 * The image sources in the rendered rich text (page, panel and question titles and descriptions,
 * choice labels, html) of the current page and the next one. The current page counts too: with
 * one question per page, its later questions are still to come. While a start page shows, the
 * current page is the first page after it.
 */
export function upcomingImageSources(model: SurveyModel): string[] {
  if (model.state !== "running" && model.state !== "starting") return [];
  const pages: (PageModel | undefined)[] = [
    model.currentPage,
    model.visiblePages[model.currentPageNo + 1],
  ];
  const sources = pages
    .flatMap((page) => (page ? containerTexts(page) : []))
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
