"use client";

import { useEffect } from "react";
import type {
  SurveyCreatorModel,
  TabJsonEditorBasePlugin,
} from "survey-creator-core";
import { SURVEY_CREATOR_BUILT_IN_TAB } from "@/lib/survey-js";
import {
  bindDefinitionSource,
  unbindDefinitionSource,
} from "../definition-source";

const { json: JSON_TAB, designer: DESIGNER_TAB } = SURVEY_CREATOR_BUILT_IN_TAB;

/** A survey to put on the canvas. A new object loads again, also when the survey is the same. */
export type LoadedSurvey = { json: object | null };

/**
 * On the JSON tab the Creator ignores a new survey, and leaving the tab applies its text, or is
 * refused when that text has errors. Without its model the tab closes and applies nothing.
 */
export function discardJsonTab(creator: SurveyCreatorModel) {
  if (creator.activeTab !== JSON_TAB) return;
  const plugin = creator.getPlugin<TabJsonEditorBasePlugin>(JSON_TAB);
  const { model } = plugin;
  plugin.model = undefined!;
  creator.activeTab = DESIGNER_TAB;
  model?.dispose();
}

/**
 * Puts a survey on the canvas, whatever tab is open. The Creator gets its own copy; `json` stays
 * the source that a save merges the edits into.
 */
export function showSurvey(creator: SurveyCreatorModel, json: object) {
  discardJsonTab(creator);
  creator.JSON = structuredClone(json);
  bindDefinitionSource(creator, json, { keepUnknown: true });
}

/**
 * Puts a survey on the canvas when `loaded` changes, and at no other time: a page refresh never
 * replaces what the author sees.
 */
export function useLoadedSurvey(
  creator: SurveyCreatorModel | null,
  loaded: LoadedSurvey,
) {
  useEffect(() => {
    if (!creator || !loaded.json) return;
    showSurvey(creator, loaded.json);
    return () => unbindDefinitionSource(creator);
  }, [creator, loaded]);
}
