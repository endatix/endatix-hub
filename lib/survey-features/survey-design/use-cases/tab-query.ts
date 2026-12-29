import {
  CREATOR_TAB_QUERY_KEY,
  parseCreatorTabUrlSlug,
  SURVEY_CREATOR_BUILT_IN_TAB,
} from "@/lib/survey-js";

/** In the state of a history entry that opening Preview added: the `?tab=` of the entry before it. */
const PREVIEW_STEP = "endatixPreviewStep";
type PreviewStep = { from: string | null };

/** Next drops the mark from the current entry when it writes the entry anew, as after a rename or a publish. */
let currentStep: PreviewStep | undefined;

/** The current entry is another one now: a mark is never carried from one entry to another. */
export function forgetPreviewStep(): void {
  currentStep = undefined;
  globalThis.window.removeEventListener("popstate", forgetPreviewStep, true);
}

const readPreviewStep = (): PreviewStep | undefined =>
  globalThis.window.history.state?.[PREVIEW_STEP] ?? currentStep;

/** Kept until the browser moves to another entry. */
function rememberPreviewStep(step: PreviewStep) {
  currentStep = step;
  // In the capture phase, so before Next hears of the move and React reads the step for the old entry.
  globalThis.window.addEventListener("popstate", forgetPreviewStep, true);
  return { [PREVIEW_STEP]: step };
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
    history.pushState(rememberPreviewStep({ from }), "", address);
  } else if (step) {
    history.replaceState(rememberPreviewStep(step), "", address);
  } else {
    history.replaceState(null, "", address);
  }
}
