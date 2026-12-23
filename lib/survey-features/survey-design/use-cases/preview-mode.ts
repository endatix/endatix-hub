import type { SurveyCreatorModel } from "survey-creator-core";
import {
  canonicalizeCreatorTabId,
  SURVEY_CREATOR_BUILT_IN_TAB,
} from "@/lib/survey-js";

const { designer, preview } = SURVEY_CREATOR_BUILT_IN_TAB;
/** Marks the history entry that opening Preview added, so that the page never adds a second one. */
const PREVIEW_STEP = "endatixPreviewStep";

/** Going back takes a moment; a second press in between would leave the designer. */
let isGoingBack = false;

const isPreview = (tabId: string) =>
  canonicalizeCreatorTabId(tabId) === preview;

/** For a page with its own Preview button. The tab stays in `creator.tabs`, so `?tab=preview` works. */
export function hidePreviewTab(creator: SurveyCreatorModel): void {
  for (const tab of creator.tabs) {
    if (isPreview(tab.id)) tab.visible = false;
  }
}

const isOnPreviewStep = () =>
  Boolean(globalThis.window.history.state?.[PREVIEW_STEP]);

/** Writes a tab's address. Preview gets a step of its own, so the browser's Back returns to the editing. */
export function writeTabAddress(
  address: string,
  isPreviewShown: boolean,
): void {
  const { history } = globalThis.window;
  const step = { [PREVIEW_STEP]: true };
  if (isOnPreviewStep()) history.replaceState(step, "", address);
  else if (isPreviewShown) history.pushState(step, "", address);
  else history.replaceState(null, "", address);
}

function goBackOnce(): void {
  isGoingBack = true;
  const { window } = globalThis;
  window.addEventListener("popstate", () => (isGoingBack = false), {
    once: true,
  });
  window.history.back();
}

/** Opens Preview, or returns to where the author was. The Creator can refuse to leave a broken JSON text. */
export function togglePreview(creator: SurveyCreatorModel): void {
  if (isGoingBack) return;
  if (!isPreview(creator.activeTab)) creator.activeTab = preview;
  else if (isOnPreviewStep()) goBackOnce();
  else creator.activeTab = designer;
}
