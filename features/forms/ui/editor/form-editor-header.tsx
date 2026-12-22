"use client";

import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DisabledButton } from "@/components/ui/disabled-button";
import { ArrowLeftIcon } from "lucide-react";
import {
  SurveyDesignSaveButton,
  SurveyDesignStatusBadge,
} from "@/lib/survey-features/survey-design/ui";
import { FormEditorHeaderState } from "./use-form-editor-header.hook";
import FormPublicStatus from "./form-public-status";

interface FormEditorHeaderProps extends FormEditorHeaderState {
  isCurrentThemeModified: boolean;
  isPublic?: boolean;
  /** The saved draft differs from the live form. */
  hasUnpublishedChanges: boolean;
  canEdit: boolean;
  publishAction: ReactNode;
  /** Names where Back goes ("Back to Participants"); it does not save. */
  backLabel: string;
}

/** Gives way to the badge about the work in progress. */
function UnpublishedBadge({
  isShown,
  isBusy,
}: Readonly<{ isShown: boolean; isBusy: boolean }>) {
  if (!isShown || isBusy) return null;
  return <Badge variant="outline">Unpublished changes</Badge>;
}

type FormNameProps = Pick<
  FormEditorHeaderState,
  | "isEditingName"
  | "name"
  | "inputRef"
  | "handleKeyDown"
  | "setIsEditingName"
  | "setName"
> & { canEdit: boolean };

function FormName({
  isEditingName,
  name,
  inputRef,
  handleKeyDown,
  setIsEditingName,
  setName,
  canEdit,
}: Readonly<FormNameProps>) {
  if (!canEdit) return <span className="px-1 text-lg font-bold">{name}</span>;
  if (isEditingName)
    return (
      <input
        ref={inputRef}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={handleKeyDown}
        className="rounded border border-border text-lg font-bold"
        autoFocus
      />
    );
  return (
    <button
      type="button"
      className="cursor-text px-1 text-lg font-bold hover:rounded hover:border hover:border-border"
      onClick={() => setIsEditingName(true)}
    >
      {name}
    </button>
  );
}

export default function FormEditorHeader({
  isEditingName,
  name,
  inputRef,
  isPending,
  isSaving,
  hasUnsavedChanges,
  hasJsonErrors,
  isOnJsonTab,
  isJsonModified,
  showSavedSuccess,
  isCurrentThemeModified,
  isPublic,
  hasUnpublishedChanges,
  canEdit,
  publishAction,
  backLabel,
  handleSaveAndGoBack,
  handleKeyDown,
  saveFormHandler,
  clearSavedSuccess,
  setIsEditingName,
  setName,
}: FormEditorHeaderProps) {
  const saveDisabled = isPending || isSaving || hasJsonErrors;
  const showInvalidJson = isOnJsonTab && hasJsonErrors;
  const showUnsavedChanges =
    !hasJsonErrors && (hasUnsavedChanges || isCurrentThemeModified);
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

        <FormName
          isEditingName={isEditingName}
          name={name}
          inputRef={inputRef}
          handleKeyDown={handleKeyDown}
          setIsEditingName={setIsEditingName}
          setName={setName}
          canEdit={canEdit}
        />
        <FormPublicStatus isPublic={isPublic} />
      </div>
      <div className="flex items-center gap-2">
        <SurveyDesignStatusBadge
          isOnJsonTab={isOnJsonTab}
          isJsonModified={isJsonModified}
          hasJsonErrors={showInvalidJson}
          hasUnsavedChanges={showUnsavedChanges}
          isSaving={isSaving}
          showSavedSuccess={showSavedSuccess}
          onSavedSuccessDismiss={clearSavedSuccess}
        />
        <UnpublishedBadge
          isShown={hasUnpublishedChanges}
          isBusy={showUnsavedChanges || hasJsonErrors || isSaving}
        />
        {canEdit ? (
          <SurveyDesignSaveButton
            disabled={saveDisabled}
            onClick={saveFormHandler}
            label="Save"
            isPending={isSaving}
            savingLabel="Saving..."
          />
        ) : (
          <DisabledButton tooltip="You don't have permission to edit this form.">
            Save
          </DisabledButton>
        )}
        {publishAction}
      </div>
    </div>
  );
}
