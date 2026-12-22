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
import { useState, useCallback, useRef } from "react";
import { useFormAssistant } from "@/features/forms/use-cases/design-form/form-assistant.context";
import { Result } from "@/lib/result";
import type { FormDesignReturn } from "../../form-workspace";
import { DraftConflictDialog } from "../../edit-draft/draft-conflict-dialog";
import { useFormDraft } from "../../edit-draft/use-form-draft";
import { PublishButton } from "../../publish-form/ui/publish-button";
import { PublishDialog } from "../../publish-form/ui/publish-dialog";
import { usePublishForm } from "../../publish-form/use-publish-form";
import type { DesignerAudience, FormEditorHandle } from "../editor/form-editor";
import { AssistantVersionDialog } from "./assistant-version-dialog";
import { useAssistantVersion } from "./use-assistant-version";

export interface FormDesignerWrapperProps {
  formId: string;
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

/** The open draft, what loads onto the canvas, and what the author chose when the draft changed elsewhere. */
function useOpenDraft(formId: string, opened: FormDraft, canEdit: boolean) {
  const { setHasUnsavedChanges, setIsJsonModified } = useSurveyDesigner();
  const editor = useRef<FormEditorHandle | null>(null);
  const draft = useFormDraft(formId, opened);
  const { load, loaded, setConflict, resolveConflict } = draft;

  const onEditorReady = useCallback((ready: FormEditorHandle) => {
    editor.current = ready;
  }, []);
  const saveAll = useCallback(
    async () => (await editor.current?.saveAll()) ?? false,
    [],
  );
  // Until the editor has loaded, or without the permission to edit, there are no edits to save.
  const saveSurvey = useCallback(
    async () => !canEdit || ((await editor.current?.saveSurvey()) ?? true),
    [canEdit],
  );
  const readSurvey = useCallback(
    () => editor.current?.survey() ?? Result.success(loaded.json ?? {}),
    [loaded],
  );
  const loadAnswer = useCallback(
    (survey: object) => {
      load(survey);
      setHasUnsavedChanges(true);
    },
    [load, setHasUnsavedChanges],
  );
  const assistant = useAssistantVersion({ readSurvey, onUse: loadAnswer });
  const onStale = useCallback(
    (head: FormDraft) => {
      // The canvas now differs from the saved draft, so Save has something to do.
      if (canEdit) setHasUnsavedChanges(true);
      setConflict(head);
    },
    [canEdit, setHasUnsavedChanges, setConflict],
  );
  const loadTheirs = useCallback(() => {
    resolveConflict("theirs");
    setHasUnsavedChanges(false);
    setIsJsonModified(false);
  }, [resolveConflict, setHasUnsavedChanges, setIsJsonModified]);
  const replaceTheirs = useCallback(() => {
    resolveConflict("mine");
    void saveSurvey();
  }, [resolveConflict, saveSurvey]);

  return {
    ...draft,
    onEditorReady,
    saveAll,
    saveSurvey,
    assistant,
    onStale,
    loadTheirs,
    replaceTheirs,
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
  const { isAssistantEnabled } = useFormAssistant();
  const [isThemeUnsaved, setIsThemeUnsaved] = useState(false);
  const draft = useOpenDraft(formId, opened, canEdit);
  const { hasUnpublishedChanges } = draft.head;

  const backHref = designReturn?.href ?? (`/forms/${formId}` as Route);
  const handleNavigateBack = useCallback(() => {
    router.push(backHref);
  }, [router, backHref]);

  const headerState = useFormEditorHeader({
    formId,
    initialFormName: formName,
    isCurrentThemeModified: isThemeUnsaved,
    onSave: draft.saveAll,
    onNavigateBack: handleNavigateBack,
    canEdit,
  });
  const publishing = usePublishForm({
    formId,
    latest: draft.latest,
    save: draft.saveSurvey,
    onStale: draft.onStale,
    onEnded: draft.refresh,
  });
  // Without the permission to edit, only the saved draft counts: nothing on screen is ever saved.
  const hasUnsavedSurvey =
    canEdit && (headerState.hasUnsavedChanges || headerState.isJsonModified);

  const shared = {
    ...editorProps,
    formId,
    formName,
    themeId,
    isPublic,
    loaded: draft.loaded,
    onSaveDraft: draft.save,
    onEditorReady: draft.onEditorReady,
    onThemeModificationChange: setIsThemeUnsaved,
  };

  return (
    <div className="flex h-full flex-col">
      <FormEditorHeader
        {...headerState}
        isCurrentThemeModified={isThemeUnsaved}
        isPublic={isPublic}
        hasUnpublishedChanges={hasUnpublishedChanges}
        canEdit={canEdit}
        backLabel={`Back to ${designReturn?.label ?? "Overview"}`}
        publishAction={
          <PublishButton
            blockedBy={publishBlockedBy({
              canPublish,
              hasJsonErrors: canEdit && headerState.hasJsonErrors,
              hasChanges: hasUnpublishedChanges || hasUnsavedSurvey,
            })}
            isPublishing={publishing.view.step === "publishing"}
            onClick={publishing.open}
          />
        }
      />
      <PublishDialog
        publishing={publishing}
        hasUnsavedChanges={hasUnsavedSurvey}
        isThemeUnsaved={isThemeUnsaved}
        savedDraft={draft.head}
        hasUnpublishedChanges={hasUnpublishedChanges}
      />
      <DraftConflictDialog
        isOpen={draft.conflict !== undefined}
        canEdit={canEdit}
        onKeepEditing={() => draft.resolveConflict("keep-editing")}
        onLoadTheirs={draft.loadTheirs}
        onReplaceTheirs={draft.replaceTheirs}
      />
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
