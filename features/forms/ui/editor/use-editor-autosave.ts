import { useCallback, useEffect, useEffectEvent } from "react";
import type { SurveyCreatorModel } from "survey-creator-core";
import { Result } from "@/lib/result";
import { useSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import type { useJsonEditor } from "@/lib/survey-features/json-editor/use-json-editor.hook";
import {
  PAUSED,
  type DraftAutosaving,
} from "../../edit-draft/use-draft-autosave";

/** How long text typed in the JSON tab waits before it is saved. */
const TEXT_SAVE_MS = 1500;

/** The autosave of someone who can edit; without it the canvas is never saved. */
export type EditorAutosave = Pick<
  DraftAutosaving,
  "connect" | "record" | "recordCanvas" | "reportText" | "isFinishing"
>;

type JsonTab = Pick<
  ReturnType<typeof useJsonEditor>,
  "prepareSave" | "hasEditedText" | "onTextEdit"
> & {
  /** Text is not saved while the author must first choose a draft. */
  isPaused: boolean;
};

/**
 * Connects the canvas to the autosave, and hands it the JSON tab's text, which the Creator applies
 * only when the tab closes. The returned call does so now; an error says why the text cannot be saved.
 */
export function useEditorAutosave(
  creator: SurveyCreatorModel | null,
  { connect, record, reportText }: Partial<EditorAutosave>,
  { prepareSave, hasEditedText, onTextEdit, isPaused }: JsonTab,
) {
  const { isJsonModified, hasJsonErrors, setIsJsonModified } =
    useSurveyDesigner();
  const commitTextOf = useCallback(
    (
      editor: SurveyCreatorModel | null,
      save: EditorAutosave["record"] | undefined,
    ): Result<void> => {
      if (!save || !hasEditedText()) return Result.success(undefined);
      const prepared = prepareSave(editor);
      reportText?.(Result.isError(prepared) ? prepared.message : undefined);
      if (Result.isError(prepared)) return prepared;
      if (!save(prepared.value.payload)) return Result.error(PAUSED);
      if (prepared.value.acknowledge()) setIsJsonModified(false);
      return Result.success(undefined);
    },
    [reportText, hasEditedText, prepareSave, setIsJsonModified],
  );
  const commitText = useCallback(
    () => commitTextOf(creator, record),
    [commitTextOf, creator, record],
  );

  // The browser's own Back closes the page without a word: what the JSON tab holds goes along.
  // It belongs to the canvas that closes, which is no longer `creator` when another one replaces it.
  const commitLastText = useEffectEvent(commitTextOf);
  useEffect(() => {
    if (!creator || !connect) return;
    const disconnect = connect(creator);
    return () => disconnect(Result.isError(commitLastText(creator, record)));
  }, [creator, connect, record]);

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
