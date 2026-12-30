"use client";

import { useEffect, useRef } from "react";
import { Helpers } from "survey-core";
import type { SurveyCreatorModel } from "survey-creator-core";
import { bindDefinitionSource, definitionSource, unbindDefinitionSource } from "../definition-source";
import { discardJsonTab } from "./use-loaded-survey";

/** Definition equality — survey-core defaults compare answers. See AGENTS.md SurveyJS domain. */
const SAME_DEFINITION = {
  ignoreOrder: false,
  caseSensitive: true,
  trimStrings: false,
  doNotConvertNumbers: true,
} as const;

function isSameDefinition(left: object | null, right: object): boolean {
  return Helpers.checkIfValuesEqual(left, right, SAME_DEFINITION);
}

type Applied = { creator: SurveyCreatorModel; json: object };

function alreadyLoaded(next: Applied, last: Applied | null) {
  if (last?.creator !== next.creator) return false;
  return isSameDefinition(last.json, next.json) || isSameDefinition(next.creator.JSON, next.json);
}

/** Puts the definition on the canvas again, once types it left out are registered. */
export function reloadDefinition(creator: SurveyCreatorModel) {
  const source = definitionSource(creator)?.authored;
  if (!source) return;
  discardJsonTab(creator);
  creator.JSON = structuredClone(source);
  bindDefinitionSource(creator, source);
}

/** Loads a saved canvas snapshot into the Creator without clobbering live edits.
 * Creator gets its own copy: it mutates nested locale objects during editing,
 * and the fetched definition remains the source for merging and Save readback. */
export function useCreatorJson(
  creator: SurveyCreatorModel | null,
  json: object | null,
) {
  const last = useRef<Applied | null>(null);
  useEffect(() => () => {
    if (creator) unbindDefinitionSource(creator);
    last.current = null;
  }, [creator]);

  useEffect(() => {
    if (!creator || !json) return;
    const next = { creator, json };
    // The page refresh after a Save brings that Save back. It must not reset a newer edit.
    if (definitionSource(creator)?.consumeSaveEcho(json)) { last.current = next; return; }
    if (alreadyLoaded(next, last.current)) return;
    creator.JSON = structuredClone(json);
    bindDefinitionSource(creator, json);
    last.current = next;
  }, [creator, json]);
}
