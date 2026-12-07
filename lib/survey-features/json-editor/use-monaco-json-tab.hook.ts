"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SurveyCreatorModel } from "survey-creator-core";
import { loadedMonaco, loadMonaco, warmMonaco } from "./load-monaco";
import { bindMonacoJsonTab } from "./monaco-json-tab";

export interface UseMonacoJsonTabOptions {
  /** Monaco failed to load and the JSON tab fell back to the textarea. */
  onLoadFailed: (error: unknown) => void;
}

/**
 * The JSON Editor tab in Monaco without holding up the Creator. Call
 * `bindMonacoTab` right after `new SurveyCreator(...)`, before the Creator is
 * rendered; once it is, Monaco loads in the background.
 */
export function useMonacoJsonTab(
  creator: SurveyCreatorModel | null,
  { onLoadFailed }: UseMonacoJsonTabOptions,
) {
  const [isJsonTabLoading, setJsonTabLoading] = useState(false);
  const onLoadFailedRef = useRef(onLoadFailed);
  useEffect(() => {
    onLoadFailedRef.current = onLoadFailed;
  }, [onLoadFailed]);

  const bindMonacoTab = useCallback(
    (newCreator: SurveyCreatorModel) =>
      bindMonacoJsonTab(newCreator, {
        loaded: loadedMonaco,
        load: loadMonaco,
        onLoadingChange: setJsonTabLoading,
        onLoadFailed: (error) => onLoadFailedRef.current(error),
      }),
    [],
  );

  useEffect(() => {
    if (creator) return warmMonaco();
  }, [creator]);

  return { bindMonacoTab, isJsonTabLoading };
}
