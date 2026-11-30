"use client";

import { Button } from "@/components/ui/button";
import { ArrowLeftIcon } from "lucide-react";
import {
  SurveyDesignSaveButton,
  SurveyDesignStatusBadge,
} from "@/lib/survey-features/survey-design/ui";
import { FormEditorHeaderState } from "./use-form-editor-header.hook";
import FormPublicStatus from "./form-public-status";
import { DraftSaveStatus } from "../../edit-draft/draft-status";
import { useEditorDraft } from "../../edit-draft/draft-editor-context";
import { HeaderStatusProvider } from "./header-status-context";

interface FormEditorHeaderProps extends FormEditorHeaderState {
  publishControl?: React.ReactNode;
  isCurrentThemeModified: boolean;
  isPublic?: boolean;
  /** Names where Back goes ("Back to Participants"); it does not save. */
  backLabel: string;
}

function SaveIndicators({ themeModified, ...props }: React.ComponentProps<typeof SurveyDesignStatusBadge> & { themeModified: boolean }) {
  const draft = useEditorDraft();
  const legacy = draft?.view.status !== "conflict" && (!draft || props.hasJsonErrors || themeModified);
  return <>
    <DraftSaveStatus hasUnsavedChanges={props.hasUnsavedChanges} />
    {legacy && <SurveyDesignStatusBadge {...props} />}
  </>;
}

function EditorSaveButton({disabled, saving, save, themeModified}: Readonly<{disabled:boolean; saving:boolean; save():void; themeModified:boolean}>) {
  const draft = useEditorDraft();
  if (draft && !themeModified) return null;
  return <SurveyDesignSaveButton disabled={disabled} onClick={save} label={draft ? "Save theme" : "Save"} isPending={saving} savingLabel="Saving..."/>;
}

type NameProps = Pick<FormEditorHeaderState, "name" | "isEditingName" | "inputRef" | "handleKeyDown" | "setName" | "setIsEditingName">;
function EditorName({name, isEditingName, inputRef, setName, handleKeyDown, setIsEditingName}: Readonly<NameProps>) {
  const disabled = useEditorDraft()?.view.status === "conflict";
  if (isEditingName) return <input ref={inputRef} disabled={disabled} value={name} onChange={e => setName(e.target.value)}
    onKeyDown={handleKeyDown} className="min-w-0 max-w-full rounded border border-border text-lg font-bold" autoFocus/>;
  return <button type="button" disabled={disabled} className="max-w-full truncate px-1 text-lg font-bold hover:rounded hover:border hover:border-border"
    onClick={() => setIsEditingName(true)}>{name}</button>;
}

export default function FormEditorHeader({
  publishControl,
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
  backLabel,
  handleSaveAndGoBack,
  handleKeyDown,
  saveFormHandler,
  clearSavedSuccess,
  setIsEditingName,
  setName,
}: FormEditorHeaderProps) {
  const draft = useEditorDraft();
  const conflict = draft?.view.status === "conflict";
  const saveDisabled = conflict || isPending || isSaving || hasJsonErrors;
  const showUnsavedChanges =
    !hasJsonErrors && (hasUnsavedChanges || isCurrentThemeModified);
  return (
    <HeaderStatusProvider><div className="sticky top-0 z-50 flex w-full items-center justify-between gap-2 border-b border-border/40 bg-background px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-3.5">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3.5">
        <Button
          variant="ghost"
          size="icon"
          aria-label={backLabel}
          title={backLabel}
          onClick={handleSaveAndGoBack}
          disabled={isSaving}
        >
          <ArrowLeftIcon />
        </Button>

        <EditorName {...{isEditingName, name, inputRef, handleKeyDown, setName, setIsEditingName}}/>
        <span className={draft ? "hidden sm:inline-flex" : "inline-flex"}><FormPublicStatus isPublic={isPublic} /></span>
          <SaveIndicators themeModified={isCurrentThemeModified}
            isOnJsonTab={isOnJsonTab}
            isJsonModified={isJsonModified}
            hasJsonErrors={isOnJsonTab && hasJsonErrors}
            hasUnsavedChanges={showUnsavedChanges}
            isSaving={isSaving}
            showSavedSuccess={showSavedSuccess}
            onSavedSuccessDismiss={clearSavedSuccess}
          />
      </div>
      <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">
        <EditorSaveButton disabled={saveDisabled} saving={isSaving} save={saveFormHandler}
          themeModified={isCurrentThemeModified} />
        {publishControl}
      </div>
    </div></HeaderStatusProvider>
  );
}
