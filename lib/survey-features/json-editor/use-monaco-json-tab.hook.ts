"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLatestRef } from "@/lib/utils/hooks/use-latest-ref";
import type { SurveyCreatorModel } from "survey-creator-core";
import { loadedMonaco, loadMonaco, warmMonaco } from "./load-monaco";
import { bindMonacoJsonTab, type MonacoJsonTabBinding } from "./monaco-json-tab";

export interface UseMonacoJsonTabOptions {
  /** Monaco failed to load and the JSON tab fell back to the textarea. */
  onLoadFailed: (error: unknown) => void;
}

function bindToLoader(
  creator: SurveyCreatorModel,
  onLoadingChange: (loading: boolean) => void,
  onLoadFailed: React.RefObject<(error: unknown) => void>,
) {
  return bindMonacoJsonTab(creator, {
    loaded: loadedMonaco,
    load: loadMonaco,
    onLoadingChange,
    onLoadFailed: (error) => onLoadFailed.current(error),
  });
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
  const onLoadFailedRef = useLatestRef(onLoadFailed);
  const binding = useRef<MonacoJsonTabBinding | null>(null);
  /** Returns the unbind function. */
  const bindMonacoTab = useCallback((newCreator: SurveyCreatorModel) => {
    binding.current = bindToLoader(newCreator, setJsonTabLoading, onLoadFailedRef);
    return binding.current.unbind;
  }, [onLoadFailedRef]);
  const cancelJsonTabLoading = useCallback(() => binding.current?.cancelWait(), []);
  useEffect(() => (creator ? warmMonaco() : undefined), [creator]);

  return { bindMonacoTab, isJsonTabLoading, cancelJsonTabLoading };
}
