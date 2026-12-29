import type { SurveyCreatorModel } from "survey-creator-core";
import {
  parseCreatorTabUrlSlug,
  type EndatixCreatorTabId,
} from "@/lib/survey-js";
import { resolveCreatorTab } from "./resolve-creator-tab";

/** The Creator takes a title or a translation when its field loses the focus; switching the tab drops it. */
function takeFocusFromCreator() {
  const focused = globalThis.document?.activeElement;
  if (focused?.closest(".svc-creator")) (focused as HTMLElement).blur();
}

/** Applies `?tab=` to the Creator and returns the tab that actually won. */
export function loadTabFromUrl(
  creator: SurveyCreatorModel,
  queryValue: string | null | undefined,
): EndatixCreatorTabId {
  const resolved = resolveCreatorTab(
    creator,
    parseCreatorTabUrlSlug(queryValue),
  );
  if (creator.activeTab !== resolved) {
    takeFocusFromCreator();
    creator.activeTab = resolved;
  }
  return resolved;
}
