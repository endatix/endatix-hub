import { saveActiveDefinitionAction } from "../../edit-draft/save-active-definition.action";
import { updateFormThemeAction } from "@/features/themes/update-form-theme";
import { DEFAULT_THEME_ID, type ThemeSaveRequest } from "@/features/themes/manage-theme-editor";
import type { StoredTheme } from "@/features/themes";
import type { DraftAutosave } from "@/lib/survey-features/draft-autosave/controller";
import { Result, type ResultType, type Success } from "@/lib/result";
import { useContext, useRef, useCallback, useEffect } from "react";
import { keepLegacyEdit } from "@/lib/survey-features/draft-autosave/idb-draft-store";
import { downloadText } from "@/lib/utils/files-download";
import { toast } from "@/components/ui/toast";

import { LegacyScope } from "../../edit-draft/draft-editor-context";
import { LegacySubmission } from "../designer/legacy-editor-source";

export function canContinueSave<T>(result: ResultType<T>, signal?: AbortSignal): result is Success<T> {
  if (signal?.aborted) return false;
  if (Result.isSuccess(result)) return true;
  toast.error(result.message);
  return false;
}

export function useConfirmLeave(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const confirm = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", confirm);
    return () => window.removeEventListener("beforeunload", confirm);
  }, [dirty]);
}

export function usePauseThemeDecision(conflict: boolean, request: ThemeSaveRequest | null) {
  useEffect(() => {
    if (conflict) request?.resolve({action:"skip"});
  }, [conflict, request]);
}

export async function savePendingEdits(draft: DraftAutosave | undefined, dirty: boolean, saves: {
  saveThemeHandler(): Promise<unknown>; saveForm(): Promise<void>;
}) {
  if (draft?.editingPaused) return;
  if (!dirty) { toast.info("Nothing to save"); return; }
  const signal = draft?.editSignal;
  await saves.saveThemeHandler();
  if (!signal?.aborted) await saves.saveForm();
}

async function saveLegacy(editor: {formId: string; scope: string}, json: string, retire: () => void) {
  try {
    const saved = await saveActiveDefinitionAction(editor.formId, json, editor.scope);
    if (Result.isError(saved)) retire();
    return saved;
  } catch (error) {
    retire();
    throw error;
  }
}

export function useSaveEditorDocument(formId: string, draft?: DraftAutosave) {
  const scope = useContext(LegacyScope);
  const submit = useContext(LegacySubmission);
  const session = useRef<string | undefined>(undefined);
  return useCallback(async (json: string) => {
    if (draft) {
      // Some Creator extensions change the document without producing a journal emission.
      if (draft.localDocument !== json) draft.edit(json);
      await draft.resume();
      return draft.isSaved ? Result.success(formId) : Result.error("The draft has not reached the server.");
    }
    const editor = {formId, scope};
    const saved = await saveLegacy(editor, json, submit(json));
    if (!Result.isError(saved) || saved.errorCode !== "editor_mode_changed") return saved;
    session.current ??= crypto.randomUUID();
    return preserveOnCutover(editor, session.current, json);
  }, [scope, formId, draft, submit]);
}

async function preserveOnCutover(editor: { formId: string; scope: string }, sessionId: string, json: string) {
  try {
    await keepLegacyEdit(editor.scope, sessionId, json);
    return Result.error("Draft editing is now enabled. Reopen the designer to restore the changes kept on this device.");
  } catch {
    downloadText(json, `form-${editor.formId}.json`, "application/json");
    return Result.error("Draft editing is now enabled. Keep the downloaded JSON and import it after reopening the designer.");
  }
}

export function selectedThemeId(theme:StoredTheme | undefined, current?:string) {
  return theme?.themeName?.toLowerCase() === "default" ? DEFAULT_THEME_ID : theme?.id ?? current ?? DEFAULT_THEME_ID;
}

export async function saveEditorTheme(formId:string, current:string | undefined, theme:StoredTheme | undefined): Promise<ResultType<string | null>> {
  const selected = selectedThemeId(theme,current);
  if (selected === (current ?? DEFAULT_THEME_ID)) return Result.success(null);
  const result = await updateFormThemeAction({ formId, themeId: selected });
  if (!result) return Result.error("Could not update form theme.");
  return Result.isError(result)
    ? result
    : Result.success(theme?.themeName ?? null);
}
