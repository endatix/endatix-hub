"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SurveyCreatorModel } from "survey-creator-core";
import { useInitOnly } from "@/lib/utils/hooks";
import { loadedMonaco, loadMonaco, warmMonaco } from "@/lib/monaco/load-monaco";
import {
  bindMonacoJsonTab,
  type MonacoJsonTabBinding,
} from "./monaco-json-tab";
import type { JsonTabLoadingProps } from "./ui/json-tab-loading";

export interface UseMonacoJsonTabOptions {
  /** Monaco failed to load and the JSON tab fell back to the textarea. */
  onLoadFailed: (error: unknown) => void;
  /** The author cancelled the wait for the JSON tab. */
  onCancel?: () => void;
}

export interface MonacoJsonTab {
  /** Binds the JSON tab to a new Creator; returns the unbind. */
  bindMonacoTab: (creator: SurveyCreatorModel) => () => void;
  /** Props for the overlay shown while the JSON tab waits for Monaco. */
  jsonTabLoading: JsonTabLoadingProps;
}

/**
 * The JSON Editor tab in Monaco without holding up the Creator. Call
 * `bindMonacoTab` right after `new SurveyCreator(...)`, before the Creator is
 * rendered; once it is, Monaco loads in the background.
 */
export function useMonacoJsonTab(
  creator: SurveyCreatorModel | null,
  { onLoadFailed, onCancel }: UseMonacoJsonTabOptions,
): MonacoJsonTab {
  const [visible, setVisible] = useState(false);
  const onLoadFailedRef = useInitOnly(onLoadFailed);
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  });
  const binding = useRef<MonacoJsonTabBinding | null>(null);
  const bindMonacoTab = useCallback(
    (newCreator: SurveyCreatorModel) => {
      binding.current = bindMonacoJsonTab(newCreator, {
        loaded: loadedMonaco,
        load: loadMonaco,
        onLoadingChange: setVisible,
        onLoadFailed: (error) => onLoadFailedRef.current(error),
      });
      return binding.current.unbind;
    },
    [onLoadFailedRef],
  );
  const cancel = useCallback(() => {
    binding.current?.cancelWait();
    onCancelRef.current?.();
  }, []);
  useEffect(() => (creator ? warmMonaco() : undefined), [creator]);
  return { bindMonacoTab, jsonTabLoading: { visible, onCancel: cancel } };
}
