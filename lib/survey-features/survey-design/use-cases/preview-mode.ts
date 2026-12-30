import type { SurveyCreatorModel } from "survey-creator-core";
import {
  canonicalizeCreatorTabId,
  serializeCreatorTabUrlSlug,
  SURVEY_CREATOR_BUILT_IN_TAB,
  type EndatixCreatorTabId,
} from "@/lib/survey-js";
import {
  isOnPreviewStep,
  isPreviewQuery,
  readTabQuery,
  writeTabQuery,
} from "./tab-query";

const { designer, preview } = SURVEY_CREATOR_BUILT_IN_TAB;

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

function goBackOnce(): void {
  isGoingBack = true;
  const { window } = globalThis;
  window.addEventListener("popstate", () => (isGoingBack = false), {
    once: true,
  });
  window.history.back();
}

/** Without a Creator yet, the address keeps the choice until `useCreatorTabUrl` has one. */
function showTab(
  creator: SurveyCreatorModel | null,
  tab: EndatixCreatorTabId,
): void {
  if (creator) creator.activeTab = tab;
  else writeTabQuery(serializeCreatorTabUrlSlug(tab), { isPreviewStep: true });
}

/** Opens Preview, or returns to where the author was. The Creator can refuse to leave a broken JSON text. */
export function togglePreview(creator: SurveyCreatorModel | null): void {
  if (isGoingBack) return;
  const isShown = creator
    ? isPreview(creator.activeTab)
    : isPreviewQuery(readTabQuery());
  if (!isShown) showTab(creator, preview);
  else if (isOnPreviewStep()) goBackOnce();
  else showTab(creator, designer);
}
