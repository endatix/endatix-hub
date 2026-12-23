import {
  CREATOR_TAB_QUERY_KEY,
  parseCreatorTabUrlSlug,
  SURVEY_CREATOR_BUILT_IN_TAB,
} from "@/lib/survey-js";

/** Marks the history entry that opening Preview added, so that the page never adds a second one. */
const PREVIEW_STEP = "endatixPreviewStep";

type TabQueryOptions = {
  /** Preview gets a history entry of its own, so the browser's Back returns to the editing. */
  isPreviewStep?: boolean;
};

export const readTabQuery = () =>
  new URLSearchParams(globalThis.window.location.search).get(
    CREATOR_TAB_QUERY_KEY,
  );

export const isPreviewQuery = (queryValue: string | null) =>
  parseCreatorTabUrlSlug(queryValue) === SURVEY_CREATOR_BUILT_IN_TAB.preview;

export const isOnPreviewStep = () =>
  Boolean(globalThis.window.history.state?.[PREVIEW_STEP]);

function urlWithTab(queryValue: string | null): URL {
  const url = new URL(globalThis.window.location.href);
  if (queryValue) url.searchParams.set(CREATOR_TAB_QUERY_KEY, queryValue);
  else url.searchParams.delete(CREATOR_TAB_QUERY_KEY);
  return url;
}

/** Writes `?tab=` and keeps the rest of the address. */
export function writeTabQuery(
  nextQueryValue: string | null,
  { isPreviewStep = false }: TabQueryOptions = {},
): void {
  const { location, history } = globalThis.window;
  const url = urlWithTab(nextQueryValue);
  if (url.search === location.search) return;

  const address = `${url.pathname}${url.search}${url.hash}`;
  const step = { [PREVIEW_STEP]: true };
  if (isPreviewStep && isOnPreviewStep()) {
    history.replaceState(step, "", address);
  } else if (isPreviewStep && isPreviewQuery(nextQueryValue)) {
    history.pushState(step, "", address);
  } else {
    history.replaceState(null, "", address);
  }
}
