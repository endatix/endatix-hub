"use client";

import { Button } from "@/components/ui/button";
import { ArrowLeftIcon } from "lucide-react";
import {
  SurveyDesignSaveButton,
  SurveyDesignStatusBadge,
} from "@/lib/survey-features/survey-design/ui";
import { FormEditorHeaderState } from "./use-form-editor-header.hook";
import { DraftSaveStatus } from "../../edit-draft/draft-save-status";
import { useDraftSession } from "../../edit-draft/draft-session";
import FormPublicStatus from "./form-public-status";

interface FormEditorHeaderProps extends FormEditorHeaderState {
  isCurrentThemeModified: boolean;
  isPublic?: boolean;
  /** Names where Back goes ("Back to Participants"); it does not save. */
  backLabel: string;
}

/** Without autosave: whether the form has unsaved changes, and Save. */
function ManualSave({
  isPending,
  isSaving,
  hasUnsavedChanges,
  hasJsonErrors,
  isOnJsonTab,
  isJsonModified,
  showSavedSuccess,
  isCurrentThemeModified,
  saveFormHandler,
  clearSavedSuccess,
}: Readonly<FormEditorHeaderProps>) {
  return (
    <>
      <SurveyDesignStatusBadge
        isOnJsonTab={isOnJsonTab}
        isJsonModified={isJsonModified}
        hasJsonErrors={isOnJsonTab && hasJsonErrors}
        hasUnsavedChanges={
          !hasJsonErrors && (hasUnsavedChanges || isCurrentThemeModified)
        }
        isSaving={isSaving}
        showSavedSuccess={showSavedSuccess}
        onSavedSuccessDismiss={clearSavedSuccess}
      />
      <SurveyDesignSaveButton
        disabled={isPending || isSaving || hasJsonErrors}
        onClick={saveFormHandler}
        label="Save"
        isPending={isSaving}
        savingLabel="Saving..."
      />
    </>
  );
}

export default function FormEditorHeader(header: FormEditorHeaderProps) {
  const {
    isEditingName,
    name,
    inputRef,
    isPending,
    isSaving,
    isCurrentThemeModified,
    isPublic,
    backLabel,
    handleSaveAndGoBack,
    handleKeyDown,
    saveFormHandler,
    setIsEditingName,
    setName,
  } = header;
  const draft = useDraftSession();
  return (
    <div className="sticky top-0 z-50 mt-0 flex w-full items-center justify-between border-border/40 bg-background/95 px-6 pt-4 pb-4 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="flex w-full items-center gap-6">
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label={backLabel}
          title={backLabel}
          onClick={handleSaveAndGoBack}
          disabled={isSaving}
        >
          <ArrowLeftIcon />
        </Button>

        {isEditingName ? (
          <input
            ref={inputRef}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={handleKeyDown}
            className="rounded border border-border text-lg font-bold"
            autoFocus
          />
        ) : (
          <button
            type="button"
            className="cursor-text px-1 text-lg font-bold hover:rounded hover:border hover:border-border"
            onClick={() => setIsEditingName(true)}
          >
            {name}
          </button>
        )}
        <FormPublicStatus isPublic={isPublic} />
        {draft && <DraftSaveStatus session={draft} />}
      </div>
      <div className="flex items-center gap-2">
        {draft ? (
          isCurrentThemeModified && (
            <SurveyDesignSaveButton
              disabled={isPending || isSaving}
              onClick={saveFormHandler}
              label="Save theme"
              isPending={isSaving}
            />
          )
        ) : (
          <ManualSave {...header} />
        )}
      </div>
    </div>
  );
}
