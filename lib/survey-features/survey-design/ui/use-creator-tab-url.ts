"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import type { SurveyCreatorModel } from "survey-creator-core";
import {
  CREATOR_TAB_QUERY_KEY,
  serializeCreatorTabUrlSlug,
  SURVEY_CREATOR_BUILT_IN_TAB,
} from "@/lib/survey-js";
import { openShownPage } from "../use-cases/keep-shown-page";
import { loadTabFromUrl } from "../use-cases/load-tab-from-url";
import { resolveCreatorTab } from "../use-cases/resolve-creator-tab";
import { bindSetTabToUrl } from "../use-cases/set-tab-to-url";
import {
  readTabQuery,
  recallPreviewStep,
  writeTabQuery,
} from "../use-cases/tab-query";

type CreatorTabUrlOptions = {
  /** Opening Preview adds a step to the browser's history. */
  isPreviewStep?: boolean;
};

/** The JSON tab refuses at first, and opens once its editor has loaded; see `bindMonacoJsonTab`. */
const isWaitingForJsonTab = (creator: SurveyCreatorModel, tabId: string) =>
  tabId === SURVEY_CREATOR_BUILT_IN_TAB.json &&
  !creator.getPlugin(SURVEY_CREATOR_BUILT_IN_TAB.json, false);

/** Reads the browser's address: what React rendered can be older, after a quick Back. */
function showTabOfAddress(
  creator: SurveyCreatorModel,
  options: CreatorTabUrlOptions,
) {
  const resolved = loadTabFromUrl(creator, readTabQuery());
  const isRefused =
    creator.activeTab !== resolved && !isWaitingForJsonTab(creator, resolved);
  const shown = isRefused
    ? resolveCreatorTab(creator, creator.activeTab)
    : resolved;
  writeTabQuery(serializeCreatorTabUrlSlug(shown), options);
}

/** Back and Forward within this page. Leaving the page must not switch its tab. */
function bindHistoryToTab(
  creator: SurveyCreatorModel,
  options: CreatorTabUrlOptions,
): () => void {
  const { window } = globalThis;
  const { pathname } = window.location;
  const onPopState = () => {
    if (window.location.pathname !== pathname) return;
    recallPreviewStep();
    showTabOfAddress(creator, options);
  };
  recallPreviewStep();
  window.addEventListener("popstate", onPopState);
  const forgetPage = options.isPreviewStep ? openShownPage() : undefined;
  return () => {
    window.removeEventListener("popstate", onPopState);
    forgetPage?.();
  };
}

export function useCreatorTabUrl(
  creator: SurveyCreatorModel | null,
  { isPreviewStep = false }: CreatorTabUrlOptions = {},
) {
  const searchParams = useSearchParams();
  const queryValue = searchParams.get(CREATOR_TAB_QUERY_KEY);

  useEffect(() => {
    if (creator) showTabOfAddress(creator, { isPreviewStep });
  }, [creator, queryValue, isPreviewStep]);

  useEffect(
    () => (creator ? bindHistoryToTab(creator, { isPreviewStep }) : undefined),
    [creator, isPreviewStep],
  );

  useEffect(() => {
    if (!creator) {
      return;
    }

    return bindSetTabToUrl(creator, (queryValue) =>
      writeTabQuery(queryValue, { isPreviewStep }),
    );
  }, [creator, isPreviewStep]);
}
