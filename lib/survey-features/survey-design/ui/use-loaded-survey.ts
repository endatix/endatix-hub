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

/** On the JSON tab the Creator ignores a new survey, and leaving the tab applies its old text. */
function leaveJsonTab(creator: SurveyCreatorModel, json: object) {
  if (creator.activeTab !== JSON_TAB) return;
  const plugin = creator.getPlugin<TabJsonEditorBasePlugin>(JSON_TAB);
  if (plugin?.model) plugin.model.text = JSON.stringify(json);
  creator.activeTab = DESIGNER_TAB;
}

/**
 * Puts a survey on the canvas when `loaded` changes, and at no other time: a page refresh never
 * replaces what the author sees. The Creator gets its own copy; `loaded` stays the source for Save.
 */
export function useLoadedSurvey(
  creator: SurveyCreatorModel | null,
  loaded: LoadedSurvey,
) {
  useEffect(() => {
    if (!creator || !loaded.json) return;
    leaveJsonTab(creator, loaded.json);
    creator.JSON = structuredClone(loaded.json);
    bindDefinitionSource(creator, loaded.json);
    return () => unbindDefinitionSource(creator);
  }, [creator, loaded]);
}
