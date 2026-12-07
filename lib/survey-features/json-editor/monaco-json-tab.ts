"use client";

import type {
  ActiveTabChangingEvent,
  SurveyCreatorModel,
  TabbedMenuItem,
} from "survey-creator-core";
import { HubMonacoJsonPlugin, HubTextareaJsonPlugin } from "./hub-json-editor-models";
import { JSON_EDITOR_PLUGIN_NAME } from "./json-editor-state";
import type { Monaco } from "./load-monaco";

const MONACO_COMPONENT = "svc-tab-json-editor-monaco";
const TEXTAREA_COMPONENT = "svc-tab-json-editor-textarea";

export interface MonacoJsonTabOptions {
  /** Monaco when it has loaded, without starting a load. */
  loaded: () => Monaco | undefined;
  /** Loads Monaco; the JSON tab waits for it. */
  load: () => Promise<Monaco>;
  /** True while the author waits for the JSON tab. */
  onLoadingChange: (loading: boolean) => void;
  /** Monaco failed to load; the JSON tab opens Creator's textarea instead. */
  onLoadFailed: (error: unknown) => void;
}

type JsonTabEditor = "monaco" | "textarea";

function jsonTabItem(creator: SurveyCreatorModel): TabbedMenuItem | undefined {
  return creator.tabs.find((tab) => tab.id === JSON_EDITOR_PLUGIN_NAME);
}

/**
 * Lets the Creator be built before Monaco has loaded. Creator creates the JSON
 * tab's plugin the first time the tab opens, so the editor is picked then:
 * Monaco when it has loaded, Creator's textarea when it failed to load. When the
 * author opens the tab before Monaco is ready, the switch waits for the load and
 * reports it through `onLoadingChange`; choosing another tab meanwhile cancels it.
 */
export function bindMonacoJsonTab(
  creator: SurveyCreatorModel,
  options: MonacoJsonTabOptions,
): () => void {
  let failed = false;
  let waiting = false;
  let disposed = false;

  function pluginCreated() {
    return !!creator.getPlugin(JSON_EDITOR_PLUGIN_NAME, false);
  }

  function pickEditor(editor: JsonTabEditor) {
    const tab = jsonTabItem(creator);
    if (!tab || pluginCreated()) return;
    if (editor === "monaco") {
      tab.pluginCreator = () => new HubMonacoJsonPlugin(creator);
      tab.componentContent = MONACO_COMPONENT;
    } else {
      tab.pluginCreator = () => new HubTextareaJsonPlugin(creator);
      tab.componentContent = TEXTAREA_COMPONENT;
    }
  }

  function setWaiting(value: boolean) {
    if (waiting === value) return;
    waiting = value;
    options.onLoadingChange(value);
  }

  function openWhenLoaded() {
    setWaiting(true);
    options
      .load()
      .catch((error: unknown) => {
        failed = true;
        options.onLoadFailed(error);
      })
      .finally(() => {
        if (disposed || !waiting) return;
        setWaiting(false);
        creator.switchTab(JSON_EDITOR_PLUGIN_NAME);
      });
  }

  function onTabChanging(_: SurveyCreatorModel, event: ActiveTabChangingEvent) {
    if (event.tabName !== JSON_EDITOR_PLUGIN_NAME) {
      if (event.allow) setWaiting(false);
      return;
    }
    if (!event.allow || pluginCreated()) return;
    if (options.loaded()) {
      pickEditor("monaco");
      return;
    }
    if (failed) {
      pickEditor("textarea");
      return;
    }
    event.allow = false;
    if (!waiting) openWhenLoaded();
  }

  // Creator reads window.monaco once, in its constructor: route every pick through here.
  pickEditor(options.loaded() ? "monaco" : "textarea");
  creator.onActiveTabChanging.add(onTabChanging);
  return () => {
    disposed = true;
    creator.onActiveTabChanging.remove(onTabChanging);
    setWaiting(false);
  };
}
