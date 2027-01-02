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

const NAME_CLASS = "px-1 text-lg font-bold max-md:text-[15px] max-md:leading-5";

function FormName({
  isEditingName,
  name,
  inputRef,
  handleKeyDown,
  setIsEditingName,
  setName,
  canEdit,
}: Readonly<FormNameProps>) {
  if (!canEdit)
    return (
      <span title={name} className={`block truncate ${NAME_CLASS}`}>
        {name}
      </span>
    );
  if (isEditingName)
    return (
      <input
        ref={inputRef}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={handleKeyDown}
        className="w-full rounded border border-border text-lg font-bold max-md:h-11"
        autoFocus
      />
    );
  return (
    <button
      type="button"
      title={name}
      // On a phone the whole title block renames: the target reaches over the state line.
      className={`block max-w-full cursor-text hover:rounded hover:border hover:border-border max-md:after:absolute max-md:after:inset-0 max-md:after:z-10 ${NAME_CLASS}`}
      onClick={() => setIsEditingName(true)}
    >
      <span className="block truncate">{name}</span>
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
    <div className="sticky top-0 z-50 mt-0 flex w-full items-center justify-between gap-x-4 gap-y-2 border-border/40 bg-background/95 px-6 pt-4 pb-4 backdrop-blur supports-[backdrop-filter]:bg-background/60 max-md:min-h-14 max-md:gap-1 max-md:px-1.5 max-md:py-0.5">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2 max-md:flex-nowrap max-md:gap-1">
        <Button
          variant="ghost"
          size="icon-lg"
          className="max-md:size-11"
          aria-label={backLabel}
          title={backLabel}
          onClick={onBack}
          disabled={isLeaving}
        >
          <ArrowLeftIcon />
        </Button>

        {/* No width of its own when lines break, so it truncates and the status stays beside it. */}
        {/* A column on a phone: the name over its state. Wider, its parts sit in the row. */}
        <div className="relative flex min-w-0 flex-1 flex-col items-start justify-center max-md:min-h-11 md:contents">
          <div className="max-w-max min-w-16 flex-[1_1_0] max-md:w-full max-md:flex-none">
            <FormName {...nameProps} canEdit={canEdit} />
          </div>
          <FormPublicStatus isPublic={isPublic} />
          {saveStatus}
        </div>
      </div>
      <div className="ml-auto flex shrink-0 items-center justify-end gap-2 max-md:gap-1">
        {!canEdit && (
          <Badge variant="outline" className="max-md:hidden">
            View only
          </Badge>
        )}
        {themeAction}
        {publishAction}
      </div>
    </div>
  );
}
