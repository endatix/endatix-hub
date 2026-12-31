"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ITheme, Model } from "survey-core";
import {
  useStorageReadRuntime,
  useStorageView,
} from "@/features/asset-storage/client";
import { designerRuntimeDeps } from "@/features/forms/ui/editor/designer-runtime-deps";
import { initializeRespondentLanguage } from "@/features/public-form";
import { TelemetryLogger } from "@/features/telemetry";
import { useDesignerRuntime } from "@/lib/designer-runtime";
import { createLocalizedModel } from "@/lib/localization/create-localized-model";
import { applyPersonalizationToModel } from "@/lib/personalization/apply-personalization";
import { prepareSurveyRuntime } from "@/lib/questions/prepare-survey-runtime";
import { useSurveyExtensions } from "@/lib/survey-extensions/ui/use-survey-extensions";
import { useAnyAnswered } from "@/lib/survey-features/any-answered";
import { registerLocalDateTime } from "@/lib/survey-features/local-date-time";
import {
  asPreviewDefinition,
  makePreviewOnly,
} from "@/lib/survey-features/preview-only";
import { useQuestionLoops } from "@/lib/survey-features/question-loops";
import { applyFormSurveyTheme } from "@/lib/themes/survey-theme";

export type PreviewContent = {
  formId: string;
  definition: object;
  theme?: string;
  customQuestions: string[];
};

export type Mounted = { model: Model } | { failed: true } | null;

function parseTheme(theme: string | undefined): ITheme | undefined {
  if (!theme) return undefined;
  try {
    return JSON.parse(theme) as ITheme;
  } catch {
    return undefined;
  }
}

/** The uploaded pictures and files a model shows, read as the signed-in person. */
function useStaffFiles(formId: string) {
  const { setModelMetadata, prefetchPrivateReadUrlsForModel } = useStorageView({
    getReadRuntime: useStorageReadRuntime({ formId }),
  });
  return useCallback(
    (model: Model) => {
      setModelMetadata(model);
      void prefetchPrivateReadUrlsForModel(model);
    },
    [setModelMetadata, prefetchPrivateReadUrlsForModel],
  );
}

/** What the Hub adds to a model before it is drawn: extensions, data lists and loops. */
function useHubFeatures() {
  const { stateRef } = useDesignerRuntime();
  const runtimeDeps = useMemo(() => designerRuntimeDeps(stateRef), [stateRef]);
  const { isReady, onModelCreated } = useSurveyExtensions({ runtimeDeps });
  const { initGlobals: initAnyAnswered } = useAnyAnswered();
  const { initGlobals: initLoops, bindToSurvey } = useQuestionLoops();
  const initGlobals = useCallback(() => {
    registerLocalDateTime();
    initAnyAnswered();
    initLoops();
  }, [initAnyAnswered, initLoops]);
  return { isReady, onModelCreated, initGlobals, bindToSurvey };
}

type Features = ReturnType<typeof useHubFeatures>;
type ModelSetup = Pick<Features, "onModelCreated" | "initGlobals"> & {
  onTried: () => void;
};

/** survey-core's default `--sd-mobile-width`. */
const SURVEY_MOBILE_WIDTH = 600;

/** Everything the shared form does to a model before it is drawn, short of saving. */
async function prepareModel(
  { definition, theme }: PreviewContent,
  { onModelCreated, initGlobals, onTried }: ModelSetup,
) {
  initGlobals();
  const model = await createLocalizedModel(asPreviewDefinition(definition));
  makePreviewOnly(model, onTried);
  // survey-core measures only after the first paint, which shows a phone the desktop layout.
  model.setIsMobile(window.innerWidth < SURVEY_MOBILE_WIDTH);
  initializeRespondentLanguage(model);
  onModelCreated(model);
  applyPersonalizationToModel(model, undefined);
  applyFormSurveyTheme(model, parseTheme(theme));
  return model;
}

function useBuildModel(
  content: PreviewContent,
  features: Features,
  onTried: () => void,
) {
  const { onModelCreated, initGlobals } = features;
  const showFiles = useStaffFiles(content.formId);
  return useCallback(async () => {
    await prepareSurveyRuntime(content.customQuestions);
    const setup = { onModelCreated, initGlobals, onTried };
    const model = await prepareModel(content, setup);
    showFiles(model);
    return model;
  }, [content, onModelCreated, initGlobals, onTried, showFiles]);
}

function logFailure(error: unknown) {
  TelemetryLogger.error(
    "Failed to build the form preview.",
    error,
    undefined,
    "forms.preview",
  );
}

type Live = { cancelled: boolean; dispose?: () => void };

function bindModel(live: Live, model: Model, bind: Features["bindToSurvey"]) {
  const unbind = bind(model);
  live.dispose = () => {
    unbind?.();
    model.dispose();
  };
}

type Mount = {
  build: () => Promise<Model>;
  bind: Features["bindToSurvey"];
  onMounted: (mounted: Mounted) => void;
};

/** Builds and binds one model; returns how to take it down again. */
function mountModel({ build, bind, onMounted }: Mount) {
  const live: Live = { cancelled: false };
  build()
    .then((model) => {
      if (live.cancelled) return model.dispose();
      bindModel(live, model, bind);
      onMounted({ model });
    })
    .catch((error: unknown) => {
      logFailure(error);
      if (!live.cancelled) onMounted({ failed: true });
    });
  return () => {
    live.cancelled = true;
    onMounted(null);
    live.dispose?.();
  };
}

/** The latest value, read by an effect that must not run again for it. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  }, [value]);
  return ref;
}

/** The model once the extensions and questions are registered; answers go nowhere. */
export function usePreviewModel(
  content: PreviewContent,
  onTried: () => void,
): Mounted {
  const [mounted, setMounted] = useState<Mounted>(null);
  const features = useHubFeatures();
  const { isReady, bindToSurvey } = features;
  // The latest `build`, so a page refresh never starts the answers again.
  const buildRef = useLatest(useBuildModel(content, features, onTried));
  useEffect(() => {
    if (!isReady) return;
    return mountModel({
      build: () => buildRef.current(),
      bind: bindToSurvey,
      onMounted: setMounted,
    });
  }, [isReady, bindToSurvey, buildRef]);
  return mounted;
}
