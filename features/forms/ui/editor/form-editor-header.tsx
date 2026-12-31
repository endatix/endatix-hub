"use client";

import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowLeftIcon } from "lucide-react";
import { FormEditorHeaderState } from "./use-form-editor-header.hook";
import FormPublicStatus from "./form-public-status";

interface FormEditorHeaderProps extends FormEditorHeaderState {
  isPublic?: boolean;
  canEdit: boolean;
  /** Whether the edits are saved, with the details of the form's state. */
  saveStatus: ReactNode;
  /** Shown only while the theme has a change that is not saved. */
  themeAction: ReactNode;
  publishAction: ReactNode;
  /** Names where Back goes ("Back to Participants"). */
  backLabel: string;
  onBack: () => void;
  /** The last edits are being saved before the designer closes. */
  isLeaving: boolean;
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
  isPublic,
  canEdit,
  saveStatus,
  themeAction,
  publishAction,
  backLabel,
  onBack,
  isLeaving,
  ...nameProps
}: Readonly<FormEditorHeaderProps>) {
  return (
    <div className="sticky top-0 z-50 mt-0 flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 border-border/40 bg-background/95 px-6 pt-4 pb-4 backdrop-blur supports-[backdrop-filter]:bg-background/60 md:flex-nowrap">
      <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-2 lg:flex-nowrap">
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label={backLabel}
          title={backLabel}
          onClick={onBack}
          disabled={isLeaving}
        >
          <ArrowLeftIcon />
        </Button>

        {/* The name gives way, so a status with something to press is what takes the next line. */}
        <div className="max-lg:flex-1">
          <FormName {...nameProps} canEdit={canEdit} />
        </div>
        <FormPublicStatus isPublic={isPublic} />
        {saveStatus}
      </div>
      <div className="flex flex-wrap items-center gap-2 md:shrink-0 md:flex-nowrap">
        {!canEdit && <Badge variant="outline">View only</Badge>}
        {themeAction}
        {publishAction}
      </div>
    </div>
  );
}
