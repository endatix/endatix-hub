"use client";

import { useCallback, useEffect, useRef } from "react";
import { Base, Model, type IPropertyValueChangedEvent } from "survey-core";
import type {
  ActiveTabChangedEvent,
  JsonEditorBaseModel,
  LintSurveyEvent,
  SurveyCreatorModel,
  TabJsonEditorBasePlugin,
} from "survey-creator-core";
import { LINT_RULE } from "@/lib/survey-features/survey-lint";
import {
  type JsonEditorState,
  JSON_EDITOR_PLUGIN_NAME,
  JSON_EDITOR_PROPERTY_NAMES,
  NOT_ON_JSON_TAB_STATE,
  createOnJsonTabState,
} from "./json-editor-state";
import { addObfuscatedJsonDownload } from "./json-download-menu";
import { onJsonModelEdit, openModelText } from "./hub-json-editor-models";
import { Result } from "@/lib/result";
import {
  definitionSource,
  prepareDefinitionSave,
} from "../survey-design/definition-source";

const INVALID_JSON_ERROR_MESSAGE =
  "Please fix the errors in the JSON schema and try again.";
const MALFORMED_JSON_ERROR_MESSAGE =
  "JSON schema is malformed and cannot be parsed.";
const UNEXPECTED_ERROR_MESSAGE =
  "Unexpeted error. Please reload the page and try again.";
const OTHER_EDITOR_MESSAGE =
  "The JSON was typed in an editor that is no longer open.";

/** One assignment. Does not replace `rules`, call lintRules(), or touch variablePresets. */
function warnUnknownReference(
  _sender: SurveyCreatorModel,
  options: LintSurveyEvent,
): void {
  options.lintOptions.rules![LINT_RULE.unknown] = "warning";
}

/** undefined and false block; true (warnings at most) does not. */
function jsonTabBlocks(model: JsonEditorBaseModel): boolean {
  return model.allowingDeactivate() !== true;
}

/** Whether the text is a survey, asked of the text alone: no JSON tab has to be open. */
export function validateBuffer(text: string): Result<object> {
  try {
    const survey = new Model();
    survey.fromJSON(JSON.parse(text));
    if (survey.jsonErrors?.length > 0)
      return Result.validationError(INVALID_JSON_ERROR_MESSAGE);
    return Result.success(survey.toJSON());
  } catch {
    return Result.validationError(MALFORMED_JSON_ERROR_MESSAGE);
  }
}

/** The JSON tab's editor model. Not before the tab first opened: asking would build the stock one. */
export function jsonTabModel(creator: SurveyCreatorModel) {
  return creator.getPlugin<TabJsonEditorBasePlugin>(JSON_EDITOR_PLUGIN_NAME)
    ?.model;
}

/** The definition a Save submits: the canvas, or the validated JSON tab buffer. */
export function getJsonModel(
  creator: SurveyCreatorModel | null,
): Result<object> {
  if (!creator) return Result.error(UNEXPECTED_ERROR_MESSAGE);
  if (creator.activeTab !== JSON_EDITOR_PLUGIN_NAME)
    return Result.success(creator.JSON);
  const plugin: TabJsonEditorBasePlugin = creator.getPlugin(
    JSON_EDITOR_PLUGIN_NAME,
  );
  if (!plugin) return Result.error(UNEXPECTED_ERROR_MESSAGE);
  if (jsonTabBlocks(plugin.model))
    return Result.validationError(INVALID_JSON_ERROR_MESSAGE);
  return validateBuffer(plugin.model.text);
}

export type { JsonEditorState } from "./json-editor-state";

export interface UseJsonEditorOptions {
  onJsonStateChange?: (state: JsonEditorState) => void;
  /** The form's name, for the obfuscated download's file name. */
  downloadName?: string;
  /**
   * The JSON tab was built without the Hub's JSON editor (bindMonacoJsonTab), so its
   * edits never mark the form modified and Save from the tab does nothing.
   */
  onEditsNotTracked?: () => void;
}

interface JsonBuffer {
  /** The Creator whose JSON tab this is. */
  creator: SurveyCreatorModel;
  model: JsonEditorBaseModel;
  savedText: string;
  modified: boolean;
}

function editorText(buffer: JsonBuffer) {
  return { savedText: buffer.savedText, text: buffer.model.text };
}

// Activation and file import both set the editor's text. Only activation
// clears Creator's pending flag after the text is set.
function listenForJsonEdits(
  buffer: JsonBuffer,
  onEdit: (listener: () => void) => () => void,
  { onModified, onText }: { onModified: () => void; onText: () => void },
) {
  const { model } = buffer;
  let listening = true;
  const checkEdit = () => {
    if (!listening || !model.isJSONChanged) return;
    if (!buffer.modified && model.text !== buffer.savedText) {
      buffer.modified = true;
      onModified();
    }
    onText();
  };
  const stop = onEdit(() =>
    model.isProcessingImmediately ? queueMicrotask(checkEdit) : checkEdit(),
  );
  return () => {
    listening = false;
    stop();
  };
}

function useJsonSaveBuffer() {
  const activeBuffer = useRef<JsonBuffer | null>(null);
  const latestSave = useRef(0);
  const captureJsonSave = useCallback(() => {
    const save = ++latestSave.current;
    const buffer = activeBuffer.current;
    const submitted = buffer?.model.text;
    return () => {
      if (activeBuffer.current !== buffer || save !== latestSave.current)
        return false;
      if (!buffer || submitted === undefined) return true;
      buffer.savedText = submitted;
      buffer.modified = buffer.model.text !== submitted;
      return !buffer.modified;
    };
  }, []);
  const prepareSave = useCallback(
    (creator: SurveyCreatorModel | null) =>
      prepareCreatorSave(creator, activeBuffer, captureJsonSave),
    [captureJsonSave],
  );
  /** Asked while the page closes, when React may not have rendered the last edit yet. */
  const hasEditedText = useCallback(
    () => activeBuffer.current?.modified ?? false,
    [],
  );
  const editedText = useCallback(() => {
    const buffer = activeBuffer.current;
    return buffer?.modified ? buffer.model.text : undefined;
  }, []);
  return { activeBuffer, prepareSave, hasEditedText, editedText };
}

/** The canvas or the JSON tab's text, ready to save. Text of another Creator is refused: this one's canvas never stands in for it. */
function prepareCreatorSave(
  creator: SurveyCreatorModel | null,
  activeBuffer: React.RefObject<JsonBuffer | null>,
  captureJsonSave: () => () => boolean,
) {
  const active = activeBuffer.current;
  const buffer = active?.creator === creator ? active : null;
  const validated: Result<object> =
    active?.modified && !buffer
      ? Result.validationError(OTHER_EDITOR_MESSAGE)
      : getJsonModel(creator);
  if (Result.isError(validated)) return validated;
  const request = prepareDefinitionSave(
    creator,
    validated.value,
    buffer ? editorText(buffer) : undefined,
  );
  if (Result.isError(request)) return request;
  const acknowledgeBuffer = captureJsonSave();
  return Result.success({
    payload: request.value.payload,
    acknowledge: () => {
      if (activeBuffer.current !== active) return false;
      const saved = request.value.acknowledge();
      return acknowledgeBuffer() && saved;
    },
  });
}

type ActiveBuffer = ReturnType<typeof useJsonSaveBuffer>["activeBuffer"];
type PendingText = {
  creator: SurveyCreatorModel;
  text: string;
  isWanted: () => boolean;
};

/** Text that waits for the tab to open: its model exists only then. */
function usePendingText() {
  const pending = useRef<PendingText>(null);
  const openPendingText = useCallback(
    (creator: SurveyCreatorModel, model: JsonEditorBaseModel) => {
      if (pending.current?.creator !== creator) return;
      const { text, isWanted } = pending.current;
      if (isWanted()) openModelText(model, text);
      pending.current = null;
    },
    [],
  );
  return { pending, openPendingText };
}

function useOpenText(activeBuffer: ActiveBuffer) {
  const { pending, openPendingText } = usePendingText();
  /** False over unsaved text already in the tab. */
  const openText = useCallback(
    (
      creator: SurveyCreatorModel,
      text: string,
      isWanted: () => boolean = () => true,
    ) => {
      const buffer = activeBuffer.current;
      if (buffer?.creator !== creator) {
        pending.current = { creator, text, isWanted };
        creator.switchTab(JSON_EDITOR_PLUGIN_NAME);
        return true;
      }
      if (buffer.modified) return false;
      openModelText(buffer.model, text);
      return true;
    },
    [activeBuffer, pending],
  );
  return { openText, openPendingText };
}

/**
 * Registers JSON editor state and change handling with the Survey Creator.
 * Subscribes to the plugin model's onPropertyChanged for hasErrors.
 * Does not subscribe to creator.onModified; the consumer should do that for unsaved state.
 *
 * @param options.onJsonStateChange - Called when JSON tab, validation, or modified state changes.
 * @param options.downloadName - Names the obfuscated download, `<downloadName>.obf.json`.
 * @returns { registerJsonEditor } - Call with creator; returns cleanup.
 */
export function useJsonEditor(options: UseJsonEditorOptions) {
  const { onJsonStateChange, downloadName = "", onEditsNotTracked } = options;
  const { activeBuffer, prepareSave, hasEditedText, editedText } =
    useJsonSaveBuffer();
  const { openText, openPendingText } = useOpenText(activeBuffer);
  const textListeners = useRef(new Set<() => void>());
  /** Calls back after each change of the text; returns the unsubscribe. */
  const onTextEdit = useCallback((listener: () => void) => {
    const listeners = textListeners.current;
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, []);
  const downloadNameRef = useRef(downloadName);
  useEffect(() => {
    downloadNameRef.current = downloadName;
  }, [downloadName]);

  const registerJsonEditor = useCallback(
    (creator: SurveyCreatorModel): (() => void) => {
      let removeModelListener: (() => void) | undefined;

      function notify(overrides: Partial<JsonEditorState>) {
        const isJsonModified = activeBuffer.current?.modified ?? false;
        onJsonStateChange?.(
          createOnJsonTabState({ isJsonModified, ...overrides }),
        );
      }

      function closeBuffer() {
        removeModelListener?.();
        removeModelListener = undefined;
        if (activeBuffer.current?.creator === creator)
          activeBuffer.current = null;
      }

      function leaveJsonTab() {
        const buffer = activeBuffer.current;
        if (buffer && buffer.creator !== creator) return;
        if (buffer?.modified)
          definitionSource(creator)?.acceptEditorText(editorText(buffer));
        closeBuffer();
        notify(NOT_ON_JSON_TAB_STATE);
      }

      function enterJsonTab() {
        const jsonPlugin: TabJsonEditorBasePlugin = creator.getPlugin(
          JSON_EDITOR_PLUGIN_NAME,
        );
        const model = jsonPlugin?.model;
        if (!model) return;

        // Reading creator.text after an edit applies the pending buffer to Designer.
        // Compare with the saved text captured before the editor starts editing instead.
        const buffer = {
          creator,
          model,
          savedText: creator.text,
          modified: false,
        };
        activeBuffer.current = buffer;
        const onEdit = onJsonModelEdit(model);
        if (!onEdit) onEditsNotTracked?.();
        const stopEdits = onEdit
          ? listenForJsonEdits(buffer, onEdit, {
              onModified: () => notify({ hasErrors: jsonTabBlocks(model) }),
              onText: () =>
                textListeners.current.forEach((listener) => listener()),
            })
          : () => {};

        const onPropertyChanged = (
          _sender: Base,
          options: IPropertyValueChangedEvent,
        ) => {
          if (options.name === JSON_EDITOR_PROPERTY_NAMES.hasErrors) {
            notify({ hasErrors: jsonTabBlocks(model) });
          }
        };

        model.onPropertyChanged.add(onPropertyChanged);
        const onErrorListChanged = (
          _sender: Base,
          options: IPropertyValueChangedEvent,
        ) => {
          if (options.name !== "actions") return;
          notify({ hasErrors: jsonTabBlocks(model) });
        };
        model.errorList.onPropertyChanged.add(onErrorListChanged);

        removeModelListener = () => {
          model?.onPropertyChanged.remove(onPropertyChanged);
          model.errorList.onPropertyChanged.remove(onErrorListChanged);
          stopEdits();
        };

        notify({ hasErrors: jsonTabBlocks(model) });
        openPendingText(creator, model);
      }

      function onTabChanged(
        _sender: SurveyCreatorModel,
        tabOptions: ActiveTabChangedEvent,
      ) {
        if (tabOptions.tabName !== JSON_EDITOR_PLUGIN_NAME) {
          leaveJsonTab();
          return;
        }
        enterJsonTab();
      }

      const removeDownloadMenu = addObfuscatedJsonDownload(
        creator,
        () => downloadNameRef.current,
      );
      creator.onLintSurvey.add(warnUnknownReference);
      creator.onActiveTabChanged.add(onTabChanged);

      return () => {
        removeDownloadMenu();
        creator.onLintSurvey.remove(warnUnknownReference);
        creator.onActiveTabChanged.remove(onTabChanged);
        const wasOpen = activeBuffer.current?.creator === creator;
        closeBuffer();
        if (wasOpen) notify(NOT_ON_JSON_TAB_STATE);
      };
    },
    [activeBuffer, openPendingText, onJsonStateChange, onEditsNotTracked],
  );

  return {
    registerJsonEditor,
    prepareSave,
    hasEditedText,
    editedText,
    openText,
    onTextEdit,
  };
}
