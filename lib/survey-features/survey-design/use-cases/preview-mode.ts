import type { SurveyCreatorModel } from "survey-creator-core";
import {
  canonicalizeCreatorTabId,
  SURVEY_CREATOR_BUILT_IN_TAB,
} from "@/lib/survey-js";

const { designer, preview } = SURVEY_CREATOR_BUILT_IN_TAB;
/** Marks the history entry that opening Preview added; any later change of the address drops it. */
const PREVIEW_STEP = "endatixPreviewStep";

const isPreview = (tabId: string) =>
  canonicalizeCreatorTabId(tabId) === preview;

/** For a page with its own Preview button. The tab stays in `creator.tabs`, so `?tab=preview` works. */
export function hidePreviewTab(creator: SurveyCreatorModel): void {
  for (const tab of creator.tabs) {
    if (isPreview(tab.id)) tab.visible = false;
  }
}

/** Writes Preview's address as a step of its own, so that the browser's Back returns to the editing. */
export function pushPreviewStep(address: string): void {
  globalThis.window.history.pushState({ [PREVIEW_STEP]: true }, "", address);
}

/** Opens Preview, or returns to where the author was. The Creator can refuse to leave a broken JSON text. */
export function togglePreview(creator: SurveyCreatorModel): void {
  const { history } = globalThis.window;
  if (!isPreview(creator.activeTab)) creator.activeTab = preview;
  else if (history.state?.[PREVIEW_STEP]) history.back();
  else creator.activeTab = designer;
}
