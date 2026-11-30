import { useCallback, useEffect, useEffectEvent, useRef } from "react";
import type { ActiveTabChangingEvent, ModifiedEvent, SurveyCreatorModel, TabJsonEditorBasePlugin } from "survey-creator-core";
import { JSON_CHANGED_TYPE } from "@/lib/survey-features/json-editor/json-editor-state";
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
import { toast } from "@/components/ui/toast";
import { losesNumberPrecision, NUMBER_PRECISION_MESSAGE } from "@/lib/survey-features/json-editor/number-precision";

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
) {
  const draft = useEditorDraft();
  const controller = draft?.controller;
  const {json, submitted} = useDraftJsonBuffer(formName, controller);
  const {getJsonModel} = json;
  const readDocument = useCallback(() => {
    const raw = creator?.activeTab === "json"
      ? creator.getPlugin<TabJsonEditorBasePlugin>("json").model.text : undefined;
    return editorDocument(getJsonModel(creator), raw);
  }, [creator, getJsonModel]);
  useJournalCapture(creator, draft);
  useGuardDraftTab(creator, controller);
  useAcknowledgeDraft(creator, draft, {submitted, readDocument});
  return { ...json, readDocument, controller, conflict: draft?.view.status === "conflict" };
}

function useDraftJsonBuffer(formName: string, controller?: DraftAutosave) {
  const submitted = useRef<SubmittedJson | null>(null);
  const json = useJsonEditor({
    onJsonStateChange: useJsonTabState(),
    downloadName: formName,
    onJsonEdit(model,text) {
      if (!controller) return;
      const parsed = json.getJsonModel(model);
      const document = editorDocument(parsed, text);
      const error = Result.isError(document) ? document.message : undefined;
      controller.recordJsonInput(text, error ? undefined : text, error);
      submitted.current = null;
      if (!error && Result.isSuccess(parsed)) {
        const canvas = JSON.stringify(parsed.value);
        submitted.current = {controller, revision: controller.revision, canvas, acknowledge: json.captureDraftSave(canvas)};
      }
    },
  });
  return {json, submitted};
}

interface SubmittedJson {
  controller: DraftAutosave;
  revision: number;
  canvas: string;
  acknowledge(): boolean;
}

function currentInput(edit: SubmittedJson | null, controller: DraftAutosave) {
  if (edit?.controller === controller && edit.revision === controller.revision && controller.isSaved) return edit;
  return null;
}

function editorDocument(parsed: ReturnType<ReturnType<typeof useJsonEditor>["getJsonModel"]>, raw?: string) {
  if (Result.isError(parsed)) return parsed;
  if (raw !== undefined && losesNumberPrecision(raw)) return Result.validationError<string>(NUMBER_PRECISION_MESSAGE);
  return Result.success<string>(raw ?? JSON.stringify(parsed.value));
}

function useGuardDraftTab(creator: SurveyCreatorModel | null, controller?: DraftAutosave) {
  useEffect(() => {
    if (!creator) return;
    const guard = (_: SurveyCreatorModel, event: ActiveTabChangingEvent) => {
      if (creator.activeTab !== "json") return;
      if (controller?.rawText !== undefined) event.allow = false;
      else if (losesNumberPrecision(creator.getPlugin<TabJsonEditorBasePlugin>("json").model.text)) {
        event.allow = false;
        toast.error(NUMBER_PRECISION_MESSAGE);
      }
    };
    creator.onActiveTabChanging.add(guard);
    return () => creator.onActiveTabChanging.remove(guard);
  }, [creator, controller]);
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

export function useRestoreJsonInput(creator: SurveyCreatorModel | null, controller?: DraftAutosave) {
  useEffect(() => {
    if (!creator || controller?.rawText === undefined) return;
    const raw = controller.rawText;
    creator.activeTab = "json";
    const model = (creator.getPlugin("json") as TabJsonEditorBasePlugin).model;
    let active = true;
    const restore = () => {
      if (active && creator.activeTab === "json" && "aceEditor" in model && model.aceEditor) {
        active = false;
        model.onPropertyChanged.remove(ready);
        model.text = raw;
      }
    };
    const ready = () => queueMicrotask(restore);
    model.onPropertyChanged.add(ready);
    ready();
    return () => {active = false; model.onPropertyChanged.remove(ready);};
  }, [creator,controller]);
}

export function matchesSavedJson(read: () => ReturnType<typeof editorDocument>, submitted: string) {
  const result = read();
  return Result.isSuccess(result) && result.value === submitted;
}

function useAcknowledgeDraft(
  creator: SurveyCreatorModel | null,
  draft: ReturnType<typeof useEditorDraft>,
  input: {submitted: React.RefObject<SubmittedJson | null>; readDocument: () => ReturnType<typeof editorDocument>},
) {
  const designer = useSurveyDesigner();
  const acknowledge = useEffectEvent(() => {
    if (draft?.view.status !== "saved" || !creator) return;
    const edit = currentInput(input.submitted.current, draft.controller);
    if (creator.activeTab === "json") {
      if (draft.view.head !== draft.controller.savedHead || !edit?.acknowledge()) return;
    } else if (!matchesSavedJson(input.readDocument, edit?.canvas ?? draft.controller.acceptedDocument ?? draft.view.head.jsonData)) return;
    designer.setIsJsonModified(false);
    designer.setHasUnsavedChanges(false);
  });
  useEffect(() => { acknowledge(); }, [draft?.view, creator]);
}
