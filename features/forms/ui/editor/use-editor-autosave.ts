import { useCallback, useEffect, useEffectEvent } from "react";
import type { SurveyCreatorModel } from "survey-creator-core";
import { Result } from "@/lib/result";
import { useSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import { findChangedNumbers } from "@/lib/survey-features/json-editor/changed-numbers";
import { JSON_EDITOR_PLUGIN_NAME } from "@/lib/survey-features/json-editor/json-editor-state";
import { missingQuestionTypesOf } from "@/lib/survey-features/survey-design/missing-question-types";
import { readsAsJson } from "@/lib/survey-features/json-editor/long-number-errors";
import {
  getJsonModel,
  jsonTabModel,
  type useJsonEditor,
  validateBuffer,
} from "@/lib/survey-features/json-editor/use-json-editor.hook";
import type { TextCheck, TextKeeper } from "../../edit-draft/text-keeper";
import {
  PAUSED,
  type DraftAutosaving,
} from "../../edit-draft/use-draft-autosave";

/** How long text typed in the JSON tab waits before it is saved. */
const TEXT_SAVE_MS = 1500;

/** The autosave of someone who can edit; without it the canvas is never saved. */
export type EditorAutosave = Pick<
  DraftAutosaving,
  "connect" | "record" | "recordCanvas" | "reportText" | "reshow" | "keptText"
>;

type JsonTab = Pick<
  ReturnType<typeof useJsonEditor>,
  "prepareSave" | "hasEditedText" | "editedText" | "onTextEdit"
> & {
  /** Text is not saved while the author must first choose a draft. */
  isPaused: boolean;
  /** Changes when the custom questions load. */
  questionClasses?: object | null;
};

type UnsavedReason = ReturnType<TextCheck>;

const hasLongNumber = (text: string) => findChangedNumbers(text).length > 0;

function openTabReason(
  creator: SurveyCreatorModel,
  text: string,
): UnsavedReason {
  if (!Result.isError(getJsonModel(creator))) return undefined;
  return readsAsJson(jsonTabModel(creator)) && hasLongNumber(text)
    ? "number"
    : "error";
}

function isJson(text: string) {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/** As the open tab says it: JSON that reads and holds a long number is about the number. */
function closedTabReason(text: string): UnsavedReason {
  if (isJson(text) && hasLongNumber(text)) return "number";
  return Result.isError(validateBuffer(text)) ? "error" : undefined;
}

function textCheck(creator: SurveyCreatorModel | null): TextCheck {
  return (text) => {
    // A load closes the tab before the last text is kept.
    const isOpen =
      creator?.activeTab === JSON_EDITOR_PLUGIN_NAME && !!jsonTabModel(creator);
    return isOpen ? openTabReason(creator, text) : closedTabReason(text);
  };
}

function missingTypesProblem(creator: SurveyCreatorModel) {
  try {
    const text = jsonTabModel(creator)?.text ?? "";
    const types = missingQuestionTypesOf(creator, JSON.parse(text));
    if (types.length)
      return `Custom questions could not be loaded (${types.join(", ")}). Use Try again.`;
  } catch {
    // Not JSON: the tab's own errors say so.
  }
  return undefined;
}

type Refusal = {
  creator: SurveyCreatorModel | null;
  reportText: EditorAutosave["reportText"] | undefined;
  onTextEdit: JsonTab["onTextEdit"];
  isRefused: boolean;
  questionClasses: JsonTab["questionClasses"];
};

/** A refused JSON tab says so when it is for custom questions that did not load. */
function useNameMissingTypes(refusal: Refusal) {
  const { creator, reportText, onTextEdit, isRefused, questionClasses } =
    refusal;
  useEffect(() => {
    if (!isRefused || !creator || !reportText) return;
    const check = () => reportText(missingTypesProblem(creator));
    check();
    const stop = onTextEdit(check);
    return () => {
      stop();
      reportText(undefined);
    };
  }, [creator, reportText, onTextEdit, isRefused, questionClasses]);
}

function useKeptText(
  creator: SurveyCreatorModel | null,
  keeper: TextKeeper | undefined,
  { editedText, onTextEdit }: Pick<JsonTab, "editedText" | "onTextEdit">,
) {
  useEffect(() => {
    if (!keeper) return;
    const check = textCheck(creator);
    const stop = onTextEdit(() => {
      const text = editedText();
      if (text !== undefined) keeper.edited(text, check);
    });
    const flush = () => {
      keeper.flush();
    };
    window.addEventListener("pagehide", flush);
    return () => {
      stop();
      window.removeEventListener("pagehide", flush);
    };
  }, [creator, keeper, editedText, onTextEdit]);
}

/** A closed JSON tab shows its text no longer, committed or not. */
function useSetAsideOnLeave(
  creator: SurveyCreatorModel | null,
  keeper: TextKeeper | undefined,
) {
  useEffect(() => {
    if (!creator || !keeper) return;
    const setAside = (_: unknown, { tabName }: { tabName: string }) => {
      if (tabName !== JSON_EDITOR_PLUGIN_NAME) keeper.setAside();
    };
    creator.onActiveTabChanged.add(setAside);
    return () => creator.onActiveTabChanged.remove(setAside);
  }, [creator, keeper]);
}

type CommitText = (
  editor: SurveyCreatorModel | null,
  save: EditorAutosave["record"] | undefined,
) => Result<void>;

/** Whether `save` took the text. The kept copy of it then goes once the edit is saved. */
function handOver(
  payload: Parameters<EditorAutosave["record"]>[0],
  save: EditorAutosave["record"],
  keptText: EditorAutosave["keptText"],
): boolean {
  const record = keptText?.recording(save) ?? save;
  if (!record(payload)) return false;
  keptText?.committed();
  return true;
}

function useCommitText(
  { reportText, keptText }: Partial<EditorAutosave>,
  { prepareSave, hasEditedText }: JsonTab,
): CommitText {
  const { setIsJsonModified } = useSurveyDesigner();
  return useCallback(
    (editor, save) => {
      if (!save || !hasEditedText()) return Result.success(undefined);
      const prepared = prepareSave(editor);
      reportText?.(Result.isError(prepared) ? prepared.message : undefined);
      if (Result.isError(prepared)) return prepared;
      if (!handOver(prepared.value.payload, save, keptText))
        return Result.error(PAUSED);
      if (prepared.value.acknowledge()) setIsJsonModified(false);
      return Result.success(undefined);
    },
    [reportText, hasEditedText, prepareSave, setIsJsonModified, keptText],
  );
}

function useCanvasConnection(
  creator: SurveyCreatorModel | null,
  { connect, record, keptText }: Partial<EditorAutosave>,
  commitTextOf: CommitText,
) {
  // The browser's own Back closes the page without a word: what the JSON tab holds goes along.
  // It belongs to the canvas that closes, which is no longer `creator` when another one replaces it.
  const commitLastText = useEffectEvent(commitTextOf);
  useEffect(() => {
    if (!creator || !connect) return;
    const disconnect = connect(creator);
    return () => {
      // Before the commit: text it cannot take is then on the device, not lost.
      const isKept = keptText?.flush() ?? false;
      const committed = commitLastText(creator, record);
      disconnect(Result.isError(committed) && !isKept);
    };
  }, [creator, connect, record, keptText]);
}

/**
 * The Creator applies the text itself when the tab is left, which would pass by the kept copy and
 * the changed-draft check: the autosave takes it first. A tab closed to drop its text has no model.
 */
function useCommitOnTabLeave(
  creator: SurveyCreatorModel | null,
  hasEditedText: JsonTab["hasEditedText"],
  commitText: () => void,
) {
  const commitOnLeave = useEffectEvent(() => {
    if (!creator || !hasEditedText() || !jsonTabModel(creator)) return;
    commitText();
  });
  useEffect(() => {
    if (!creator) return;
    const leave = () => commitOnLeave();
    creator.onActiveTabChanging.add(leave);
    return () => creator.onActiveTabChanging.remove(leave);
  }, [creator]);
}

/**
 * Connects the canvas to the autosave, and hands it the JSON tab's text, which the Creator applies
 * only when the tab closes. The returned call does so now; an error says why the text cannot be saved.
 */
export function useEditorAutosave(
  creator: SurveyCreatorModel | null,
  autosave: Partial<EditorAutosave>,
  jsonTab: JsonTab,
) {
  const { onTextEdit, isPaused } = jsonTab;
  const { isJsonModified, hasJsonErrors } = useSurveyDesigner();
  const commitTextOf = useCommitText(autosave, jsonTab);
  const { record } = autosave;
  const commitText = useCallback(
    () => commitTextOf(creator, record),
    [commitTextOf, creator, record],
  );
  useCanvasConnection(creator, autosave, commitTextOf);
  useCommitOnTabLeave(creator, jsonTab.hasEditedText, () => {
    // While the tab can still say what is wrong with it.
    autosave.keptText?.flush();
    commitText();
  });
  useKeptText(creator, autosave.keptText, jsonTab);
  useSetAsideOnLeave(creator, autosave.keptText);
  useNameMissingTypes({
    creator,
    reportText: autosave.reportText,
    onTextEdit: jsonTab.onTextEdit,
    isRefused: isJsonModified && hasJsonErrors,
    questionClasses: jsonTab.questionClasses,
  });

  const isTextWaiting = isJsonModified && !hasJsonErrors && !isPaused;
  useEffect(() => {
    if (!isTextWaiting) return;
    let timer = setTimeout(commitText, TEXT_SAVE_MS);
    const stop = onTextEdit(() => {
      clearTimeout(timer);
      timer = setTimeout(commitText, TEXT_SAVE_MS);
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [isTextWaiting, commitText, onTextEdit]);
  return commitText;
}
