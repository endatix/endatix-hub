"use client";

import { useFormEditorHeader } from "../editor/use-form-editor-header.hook";
import FormEditorHeader from "../editor/form-editor-header";
import FormEditorContainer from "../editor/form-editor-container";
import FormEditorWithChat from "../editor/form-editor-with-chat";
import {
  DesignSurveyProvider,
  useSurveyDesigner,
} from "@/lib/survey-features/designer/design-survey.context";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { ICreatorOptions } from "survey-creator-core";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useState, useCallback, useEffect, useRef } from "react";
import { useFormAssistant } from "@/features/forms/use-cases/design-form/form-assistant.context";
import { toast } from "@/components/ui/toast";
import { Result } from "@/lib/result";
import { parseSurveyJson } from "@/lib/survey-js";
import type { FormDesignReturn } from "../../form-workspace";
import { DraftConflictDialog } from "../../edit-draft/draft-conflict-dialog";
import { DraftSaveStatus } from "../../edit-draft/draft-save-status";
import { useFormDraft } from "../../edit-draft/use-form-draft";
import { useLeaveDesigner } from "../../edit-draft/use-leave-designer";
import { PublishButton } from "../../publish-form/ui/publish-button";
import { PublishDialog } from "../../publish-form/ui/publish-dialog";
import { usePublishForm } from "../../publish-form/use-publish-form";
import type { DesignerAudience, FormEditorHandle } from "../editor/form-editor";
import { SaveThemeButton } from "../editor/save-theme-button";
import { AssistantVersionDialog } from "./assistant-version-dialog";
import { useAssistantVersion } from "./use-assistant-version";

export interface FormDesignerWrapperProps {
  formId: string;
  /** Whose designer this is (`editorScope`): a save by another account is refused. */
  scope: string;
  /** The form's draft when the page was opened. A page refresh does not replace the open canvas. */
  draft: FormDraft;
  canEdit: boolean;
  canPublish: boolean;
  formName: string;
  options?: ICreatorOptions;
  themeId?: string;
  isPublic?: boolean;
  formIsEnabled?: boolean;
  /** The workspace page the designer was opened from; Back returns there. */
  designReturn?: FormDesignReturn;
  audience?: DesignerAudience | null;
}

type OpenDraftOptions = Pick<
  FormDesignerWrapperProps,
  "formId" | "scope" | "canEdit"
> & { opened: FormDraft };

const NOT_APPLIED =
  "The assistant's version was not applied. Choose which draft to keep, then ask again.";

/** The open draft with the editor it is on: what is unsaved, and what the assistant may replace. */
function useOpenDraft(options: OpenDraftOptions) {
  const { canEdit } = options;
  const { isJsonModified, setHasUnsavedChanges } = useSurveyDesigner();
  const editor = useRef<FormEditorHandle | null>(null);
  const draft = useFormDraft(options);
  const { controller, view, blockedBy, isPaused, latest } = draft;
  const { flush, load, conflict } = draft;

  const onEditorReady = useCallback((ready: FormEditorHandle) => {
    editor.current = ready;
  }, []);
  const saveTheme = useCallback(
    async () => editor.current?.saveTheme() ?? false,
    [],
  );
  /** Saves every edit now; the reason when some of it is not saved. */
  const settle = useCallback(async () => {
    const text = editor.current?.commitText();
    return text && Result.isError(text) ? text.message : flush();
  }, [flush]);
  const saveToPublish = useCallback(async () => {
    const problem = await settle();
    if (!problem) return true;
    if (controller?.editingPaused) conflict.review();
    else toast.error(problem);
    return false;
  }, [settle, controller, conflict]);

  // Without the permission to edit, nothing on screen is ever saved.
  const isWaiting = isJsonModified || !!view?.count;
  const isUnsaved = canEdit && (isWaiting || isPaused || !!blockedBy);
  useEffect(
    () => setHasUnsavedChanges(isUnsaved),
    [isUnsaved, setHasUnsavedChanges],
  );

  const readSurvey = useCallback(
    () =>
      editor.current?.survey() ??
      Result.success(parseSurveyJson(latest.current.jsonData) ?? {}),
    [latest],
  );
  const loadAnswer = useCallback(
    (survey: object) => {
      if (!load(survey)) toast.error(NOT_APPLIED);
    },
    [load],
  );
  const assistant = useAssistantVersion({ readSurvey, onUse: loadAnswer });

  return {
    ...draft,
    onEditorReady,
    saveTheme,
    settle,
    saveToPublish,
    isUnsaved,
    assistant,
  };
}

/** Why the author cannot publish now; `undefined` when they can. */
function publishBlockedBy(state: {
  canPublish: boolean;
  hasJsonErrors: boolean;
  hasChanges: boolean;
}) {
  if (!state.canPublish)
    return "You don't have permission to publish this form.";
  if (state.hasJsonErrors) return "Fix the errors in the JSON editor first.";
  if (!state.hasChanges) return "The live form already matches this draft.";
  return undefined;
}

function FormDesignerContent({
  formId,
  scope,
  draft: opened,
  canEdit,
  canPublish,
  formName,
  themeId,
  isPublic,
  designReturn,
  ...editorProps
}: Readonly<FormDesignerWrapperProps>) {
  const router = useRouter();
  const { hasJsonErrors } = useSurveyDesigner();
  const { isAssistantEnabled } = useFormAssistant();
  const [isThemeUnsaved, setIsThemeUnsaved] = useState(false);
  const draft = useOpenDraft({ formId, scope, opened, canEdit });
  const { isUnsaved, settle } = draft;
  const { hasUnpublishedChanges } = draft.head;

  const settleAll = useCallback(
    async () => (await settle()) === undefined && !isThemeUnsaved,
    [settle, isThemeUnsaved],
  );
  const { isLeaving, leave } = useLeaveDesigner({
    isUnsaved: isUnsaved || isThemeUnsaved,
    settle: settleAll,
  });
  const backHref = designReturn?.href ?? (`/forms/${formId}` as Route);
  const headerState = useFormEditorHeader({
    formId,
    initialFormName: formName,
    canEdit,
  });
  const publishing = usePublishForm({
    formId,
    latest: draft.latest,
    save: draft.saveToPublish,
    onStale: draft.onStale,
    onEnded: draft.refresh,
  });

  const shared = {
    ...editorProps,
    formId,
    formName,
    themeId,
    isPublic,
    loaded: draft.loaded,
    autosave: canEdit ? draft : undefined,
    isPaused: draft.isPaused || (canEdit && !!draft.error),
    onEditorReady: draft.onEditorReady,
    onThemeModificationChange: setIsThemeUnsaved,
  };

  return (
    <div className="flex h-full flex-col">
      <FormEditorHeader
        {...headerState}
        isPublic={isPublic}
        hasUnpublishedChanges={hasUnpublishedChanges}
        canEdit={canEdit}
        backLabel={`Back to ${designReturn?.label ?? "Overview"}`}
        onBack={() => void leave(() => router.push(backHref))}
        isLeaving={isLeaving}
        saveStatus={<DraftSaveStatus draft={draft} />}
        themeAction={
          canEdit &&
          isThemeUnsaved && <SaveThemeButton onSave={draft.saveTheme} />
        }
        publishAction={
          <PublishButton
            blockedBy={publishBlockedBy({
              canPublish,
              hasJsonErrors: canEdit && hasJsonErrors,
              hasChanges: hasUnpublishedChanges || isUnsaved,
            })}
            isPublishing={publishing.view.step === "publishing"}
            onClick={publishing.open}
          />
        }
      />
      <PublishDialog
        publishing={publishing}
        hasUnsavedChanges={isUnsaved}
        isThemeUnsaved={isThemeUnsaved}
        savedDraft={draft.head}
        hasUnpublishedChanges={hasUnpublishedChanges}
      />
      <DraftConflictDialog conflict={draft.conflict} canEdit={canEdit} />
      <AssistantVersionDialog {...draft.assistant.dialog} />
      {isAssistantEnabled && canEdit ? (
        <FormEditorWithChat
          {...shared}
          onAssistantAnswer={draft.assistant.onAnswer}
          readDefinition={draft.assistant.readDefinition}
        />
      ) : (
        <FormEditorContainer {...shared} readOnly={!canEdit} />
      )}
    </div>
  );
}

export default function FormDesignerWrapper(
  props: Readonly<FormDesignerWrapperProps>,
) {
  return (
    <DesignSurveyProvider>
      <FormDesignerContent {...props} />
    </DesignSurveyProvider>
  );
}
