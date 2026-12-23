"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import type { SurveyCreatorModel } from "survey-creator-core";
import {
  CREATOR_TAB_QUERY_KEY,
  serializeCreatorTabUrlSlug,
} from "@/lib/survey-js";
import { loadTabFromUrl } from "../use-cases/load-tab-from-url";
import { bindSetTabToUrl } from "../use-cases/set-tab-to-url";
import { readTabQuery, writeTabQuery } from "../use-cases/tab-query";

type CreatorTabUrlOptions = {
  /** Opening Preview adds a step to the browser's history. */
  isPreviewStep?: boolean;
};

/** Reads the browser's address: what React rendered can be older, after a quick Back. */
function showTabOfAddress(creator: SurveyCreatorModel) {
  const resolved = loadTabFromUrl(creator, readTabQuery());
  writeTabQuery(serializeCreatorTabUrlSlug(resolved));
}

/** Back and Forward within this page. Leaving the page must not switch its tab. */
function bindHistoryToTab(creator: SurveyCreatorModel): () => void {
  const { window } = globalThis;
  const { pathname } = window.location;
  const onPopState = () => {
    if (window.location.pathname === pathname) showTabOfAddress(creator);
  };
  window.addEventListener("popstate", onPopState);
  return () => window.removeEventListener("popstate", onPopState);
}

export function useCreatorTabUrl(
  creator: SurveyCreatorModel | null,
  { isPreviewStep = false }: CreatorTabUrlOptions = {},
) {
  const searchParams = useSearchParams();
  const queryValue = searchParams.get(CREATOR_TAB_QUERY_KEY);

  useEffect(() => {
    if (creator) showTabOfAddress(creator);
  }, [creator, queryValue]);

  useEffect(() => (creator ? bindHistoryToTab(creator) : undefined), [creator]);

  useEffect(() => {
    if (!creator) {
      return;
    }

    return bindSetTabToUrl(creator, (queryValue) =>
      writeTabQuery(queryValue, { isPreviewStep }),
    );
  }, [creator, isPreviewStep]);
}
