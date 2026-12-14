import { useCallback, useEffect, useEffectEvent } from "react";
import type { ModifiedEvent, SurveyCreatorModel, TabJsonEditorBasePlugin } from "survey-creator-core";
import { JSON_CHANGED_TYPE, JSON_EDITOR_PLUGIN_NAME } from "@/lib/survey-features/json-editor/json-editor-state";
import { onJsonModelEdit } from "@/lib/survey-features/json-editor/hub-json-editor-models";
import { captureJournal } from "@endatix/survey-journal";
import { useEditorDraft } from "../../edit-draft/draft-editor-context";
import type { DraftAutosave } from "@/lib/survey-features/draft-autosave/controller";
import { useSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import type { LocalEdit } from "@/lib/survey-features/draft-autosave/journal-batch";
import {
  useJsonEditor,
  type JsonEditorState,
} from "@/lib/survey-features/json-editor/use-json-editor.hook";
import { Result } from "@/lib/result";

function useJsonTabState() {
  const {
    setHasJsonErrors,
    setIsOnJsonTab,
    setIsJsonModified,
    setHasUnsavedChanges,
  } = useSurveyDesigner();
  return useCallback(
    (state: JsonEditorState) => {
      setHasJsonErrors(state.hasErrors);
      setIsOnJsonTab(state.isOnJsonTab);
      setIsJsonModified(state.isJsonModified);
      if (state.isJsonModified) setHasUnsavedChanges(true);
    },
    [setHasJsonErrors, setIsOnJsonTab, setIsJsonModified, setHasUnsavedChanges],
  );
}

export function useCreatorModified(creator: SurveyCreatorModel | null, controller: DraftAutosave | undefined, dirty: (value: boolean) => void) {
  useEffect(() => {
    if (!creator) return;
    const modified = (_: SurveyCreatorModel, event: ModifiedEvent) => {
      if (event.type === JSON_CHANGED_TYPE || controller?.editingPaused) return;
      dirty(true);
      if (controller) queueMicrotask(() => {
        if (creator.activeTab !== "json") controller.edit(JSON.stringify(creator.JSON));
      });
    };
    creator.onModified.add(modified);
    return () => creator.onModified.remove(modified);
  }, [creator, controller, dirty]);
}

export function useFormJsonEditor(
  creator: SurveyCreatorModel | null,
  formName: string,
  onEditsNotTracked?: () => void,
) {
  const draft = useEditorDraft();
  const controller = draft?.controller;
  const json = useJsonEditor({
    onJsonStateChange: useJsonTabState(),
    downloadName: formName,
    onEditsNotTracked,
    onJsonEdit(model,text) {
      if (!controller) return;
      const parsed = json.getJsonModel(model);
      controller.recordJsonInput(text, Result.isSuccess(parsed) ? JSON.stringify(parsed.value) : undefined);
    },
  });
  useJournalCapture(creator, draft);
  useAcknowledgeDraft(creator, json, draft);
  return { ...json, controller, conflict: draft?.view.status === "conflict" };
}

function useJournalCapture(creator: SurveyCreatorModel | null, draft: ReturnType<typeof useEditorDraft>) {
  const controller = draft?.controller;
  const setCreator = draft?.setCreator;
  useEffect(() => {
    if (!creator || !controller || !setCreator) return;
    setCreator(creator);
    const stop = captureJournal(creator, (records, document) => {
      // Records are detached JSON objects after capture; vendor types don't declare an index signature.
      controller.edit(document, records as unknown as LocalEdit["records"]);
    });
    return () => { setCreator(null); stop(); };
  }, [creator, controller, setCreator]);
}

// Creator builds the JSON tab's editor when the tab first opens, and may hold the
// switch while Monaco loads; restore once the Hub's editor model is active.
export function useRestoreJsonInput(creator: SurveyCreatorModel | null, controller?: DraftAutosave) {
  useEffect(() => {
    if (!creator || controller?.rawText === undefined) return;
    const raw = controller.rawText;
    let active = true;
    const restore = () => {
      if (!active || creator.activeTab !== JSON_EDITOR_PLUGIN_NAME) return;
      const plugin = creator.getPlugin(JSON_EDITOR_PLUGIN_NAME, false) as TabJsonEditorBasePlugin | undefined;
      if (!plugin?.model || !onJsonModelEdit(plugin.model)) return;
      active = false;
      creator.onActiveTabChanged.remove(changed);
      plugin.model.text = raw;
    };
    const changed = () => queueMicrotask(restore);
    creator.onActiveTabChanged.add(changed);
    creator.activeTab = JSON_EDITOR_PLUGIN_NAME;
    changed();
    return () => { active = false; creator.onActiveTabChanged.remove(changed); };
  }, [creator, controller]);
}

export function matchesSavedJson(model: SurveyCreatorModel | null, json: Pick<ReturnType<typeof useJsonEditor>, "getJsonModel">, saved: string) {
  const result = json.getJsonModel(model);
  return Result.isSuccess(result) && JSON.stringify(result.value) === saved;
}

function useAcknowledgeDraft(
  creator: SurveyCreatorModel | null,
  json: ReturnType<typeof useJsonEditor>,
  draft: ReturnType<typeof useEditorDraft>,
) {
  const designer = useSurveyDesigner();
  const acknowledge = useEffectEvent(() => {
    if (draft?.view.status !== "saved" || !creator) return;
    if (!matchesSavedJson(creator, json, draft.view.head.jsonData)) return;
    if (!json.captureJsonSave()()) return;
    designer.setIsJsonModified(false);
    designer.setHasUnsavedChanges(false);
  });
  useEffect(() => { acknowledge(); }, [draft?.view, creator]);
}
