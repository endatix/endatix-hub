"use client";

import type { ActiveTabChangingEvent, SurveyCreatorModel } from "survey-creator-core";
import { HubMonacoJsonPlugin, HubTextareaJsonPlugin } from "./hub-json-editor-models";
import { JSON_EDITOR_PLUGIN_NAME } from "./json-editor-state";
import type { Monaco } from "@/lib/monaco/load-monaco";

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

export interface MonacoJsonTabBinding {
  /** The author no longer wants the JSON tab: stay on the current tab. */
  cancelWait: () => void;
  unbind: () => void;
}

const JSON_TAB_EDITORS = {
  monaco: { create: HubMonacoJsonPlugin, component: MONACO_COMPONENT },
  textarea: { create: HubTextareaJsonPlugin, component: TEXTAREA_COMPONENT },
} as const;

type JsonTabEditor = keyof typeof JSON_TAB_EDITORS;

/** The hold on the JSON tab while Monaco loads; see bindMonacoJsonTab. */
class MonacoJsonTabHold {
  private failed = false;
  private waiting = false;

  constructor(
    private readonly creator: SurveyCreatorModel,
    private readonly options: MonacoJsonTabOptions,
  ) {}

  readonly onTabChanging = (_: SurveyCreatorModel, event: ActiveTabChangingEvent) => {
    if (event.tabName !== JSON_EDITOR_PLUGIN_NAME) {
      if (event.allow) this.setWaiting(false);
      return;
    }
    if (!event.allow || this.pluginCreated()) return;
    if (this.options.loaded() || this.failed) {
      this.pickEditor(this.options.loaded() ? "monaco" : "textarea");
      return;
    }
    event.allow = false;
    if (!this.waiting) this.openWhenLoaded();
  };

  /** Creator reads window.monaco once, in its constructor: route every pick through here. */
  pickEditor(editor: JsonTabEditor) {
    const tab = this.creator.tabs.find((item) => item.id === JSON_EDITOR_PLUGIN_NAME);
    if (!tab || this.pluginCreated()) return;
    const { create, component } = JSON_TAB_EDITORS[editor];
    tab.pluginCreator = () => new create(this.creator);
    tab.componentContent = component;
  }

  setWaiting(value: boolean) {
    if (this.waiting === value) return;
    this.waiting = value;
    this.options.onLoadingChange(value);
  }

  private pluginCreated() {
    return !!this.creator.getPlugin(JSON_EDITOR_PLUGIN_NAME, false);
  }

  private openWhenLoaded() {
    this.setWaiting(true);
    this.options
      .load()
      .catch((error: unknown) => {
        this.failed = true;
        this.options.onLoadFailed(error);
      })
      .finally(() => {
        if (!this.waiting) return;
        this.setWaiting(false);
        this.creator.switchTab(JSON_EDITOR_PLUGIN_NAME);
      });
  }
}

/**
 * Lets the Creator be built before Monaco has loaded. Creator creates the JSON
 * tab's plugin the first time the tab opens, so the editor is picked then:
 * Monaco when it has loaded, Creator's textarea when it failed to load. When the
 * author opens the tab before Monaco is ready, the switch waits for the load and
 * reports it through `onLoadingChange`; choosing another tab or `cancelWait` cancels it.
 */
export function bindMonacoJsonTab(
  creator: SurveyCreatorModel,
  options: MonacoJsonTabOptions,
): MonacoJsonTabBinding {
  const hold = new MonacoJsonTabHold(creator, options);
  hold.pickEditor(options.loaded() ? "monaco" : "textarea");
  creator.onActiveTabChanging.add(hold.onTabChanging);
  return {
    cancelWait: () => hold.setWaiting(false),
    unbind: () => {
      creator.onActiveTabChanging.remove(hold.onTabChanging);
      hold.setWaiting(false);
    },
  };
}
