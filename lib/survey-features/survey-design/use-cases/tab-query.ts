import {
  CREATOR_TAB_QUERY_KEY,
  parseCreatorTabUrlSlug,
  SURVEY_CREATOR_BUILT_IN_TAB,
} from "@/lib/survey-js";

/** In the state of a history entry that opening Preview added: the `?tab=` of the entry before it. */
const PREVIEW_STEP = "endatixPreviewStep";
type PreviewStep = { from: string | null };

/**
 * Next drops the mark from an entry it writes anew, as after a rename, so it is kept by the entry's key too.
 * Never "the current mark" until a `popstate`: Next renders the next entry before any other listener hears of it.
 */
const steps = new Map<string, PreviewStep>();

/** Without the Navigation API an entry has only its own mark. */
const entryKey = () => globalThis.window.navigation?.currentEntry?.key;

const readPreviewStep = (): PreviewStep | undefined =>
  globalThis.window.history.state?.[PREVIEW_STEP] ??
  steps.get(entryKey() ?? "");

function rememberPreviewStep(step: PreviewStep) {
  const key = entryKey();
  if (key) steps.set(key, step);
}

/** After a move or a reload, the entry's own mark is what a rewrite of the entry must not lose. */
export function recallPreviewStep(): void {
  const step = readPreviewStep();
  if (step) rememberPreviewStep(step);
}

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

export const isOnPreviewStep = () => Boolean(readPreviewStep());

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
  const step = isPreviewStep ? readPreviewStep() : undefined;
  const from = readTabQuery();
  // Not an address that names Preview already, such as a link with `?tab=test`: only its spelling changes.
  const opensPreview =
    isPreviewStep && isPreviewQuery(nextQueryValue) && !isPreviewQuery(from);
  if (opensPreview && step?.from !== from) {
    history.pushState({ [PREVIEW_STEP]: { from } }, "", address);
    rememberPreviewStep({ from });
  } else if (step) {
    history.replaceState({ [PREVIEW_STEP]: step }, "", address);
    rememberPreviewStep(step);
  } else {
    history.replaceState(null, "", address);
  }
}
