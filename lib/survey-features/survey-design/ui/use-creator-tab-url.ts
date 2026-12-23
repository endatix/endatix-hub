"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import type { SurveyCreatorModel } from "survey-creator-core";
import {
  CREATOR_TAB_QUERY_KEY,
  ENDATIX_CREATOR_TAB,
  serializeCreatorTabUrlSlug,
} from "@/lib/survey-js";
import { loadTabFromUrl } from "../use-cases/load-tab-from-url";
import { pushPreviewStep } from "../use-cases/preview-mode";
import { bindSetTabToUrl } from "../use-cases/set-tab-to-url";

const PREVIEW_SLUG = serializeCreatorTabUrlSlug(ENDATIX_CREATOR_TAB.preview);

type CreatorTabUrlOptions = {
  /** Opening Preview adds a step to the browser's history. */
  isPreviewStep?: boolean;
};

function writeTabQuery(
  nextQueryValue: string | null,
  { isPreviewStep = false }: CreatorTabUrlOptions = {},
) {
  const { location, history } = globalThis.window;
  const url = new URL(location.href);
  if (nextQueryValue) {
    url.searchParams.set(CREATOR_TAB_QUERY_KEY, nextQueryValue);
  } else {
    url.searchParams.delete(CREATOR_TAB_QUERY_KEY);
  }

  if (url.search === location.search) {
    return;
  }

  const address = `${url.pathname}${url.search}${url.hash}`;
  if (isPreviewStep && nextQueryValue === PREVIEW_SLUG) {
    pushPreviewStep(address);
    return;
  }

  history.replaceState(null, "", address);
}

export function useCreatorTabUrl(
  creator: SurveyCreatorModel | null,
  { isPreviewStep = false }: CreatorTabUrlOptions = {},
) {
  const searchParams = useSearchParams();
  const queryValue = searchParams.get(CREATOR_TAB_QUERY_KEY);

  useEffect(() => {
    if (!creator) {
      return;
    }

    const resolved = loadTabFromUrl(creator, queryValue);
    writeTabQuery(serializeCreatorTabUrlSlug(resolved));
  }, [creator, queryValue]);

  useEffect(() => {
    if (!creator) {
      return;
    }

    return bindSetTabToUrl(creator, (queryValue) =>
      writeTabQuery(queryValue, { isPreviewStep }),
    );
  }, [creator, isPreviewStep]);
}
