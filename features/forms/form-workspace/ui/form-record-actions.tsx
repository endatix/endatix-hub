"use client";

import { useRef, useState, type RefObject } from "react";
import { Eye, MoreHorizontal, Save, Share2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DeleteFormConfirm } from "@/features/forms/ui/delete-form-confirm";
import { SaveAsTemplateDialog } from "@/features/forms/ui/save-as-template-dialog";
import {
  CopyFormLinkButton,
  ShareDialog,
  type FormShare,
} from "@/features/forms/share-form";
import {
  FormPreviewDialog,
  type PreviewSummary,
} from "@/features/forms/preview-form";
import type { Form } from "@/types";
import { FormDesignButton } from "./form-design-button";
import type { FormWorkspaceSectionId } from "../form-workspace-sections";

type FormRecord = Pick<Form, "id" | "name" | "submissionsCount"> & {
  preview: PreviewSummary;
};

type RecordActionsProps = {
  formId: string;
  from?: FormWorkspaceSectionId;
  share: FormShare;
  /** Absent when the form failed to load; Design and Share still work, Preview does not. */
  form?: FormRecord | null;
};

type ShareActionsProps = {
  formId: string;
  share: FormShare;
  onShare: () => void;
};

/** Absent `onPreview`: there is no form to preview. */
function PreviewButton({ onPreview }: Readonly<{ onPreview?: () => void }>) {
  return (
    <Button
      variant="outline"
      className="hidden md:inline-flex"
      disabled={!onPreview}
      onClick={onPreview}
    >
      <Eye />
      Preview
    </Button>
  );
}

function ShareActions({ formId, share, onShare }: Readonly<ShareActionsProps>) {
  return (
    <>
      <Button
        variant="outline"
        className="hidden md:inline-flex"
        onClick={onShare}
      >
        <Share2 />
        Share
      </Button>
      <CopyFormLinkButton formId={formId} access={share.access} />
    </>
  );
}

type Dialog = "preview" | "share" | "template" | "delete" | null;

type MoreMenuProps = {
  buttonRef: RefObject<HTMLButtonElement | null>;
  hasForm: boolean;
  onPick: (dialog: Dialog) => void;
};

/** Preview and Share are here only below `md`, where their buttons are hidden. */
function MoreMenu({ buttonRef, hasForm, onPick }: Readonly<MoreMenuProps>) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild ref={buttonRef}>
        <Button variant="outline" size="icon">
          <MoreHorizontal />
          <span className="sr-only">More options</span>
        </Button>
      </DropdownMenuTrigger>
      <MoreItems hasForm={hasForm} onPick={onPick} />
    </DropdownMenu>
  );
}

function PhoneItems({ hasForm, onPick }: Readonly<MoreItemsProps>) {
  return (
    <>
      <DropdownMenuItem
        className="md:hidden"
        disabled={!hasForm}
        onSelect={() => onPick("preview")}
      >
        <Eye />
        Preview
      </DropdownMenuItem>
      <DropdownMenuItem className="md:hidden" onSelect={() => onPick("share")}>
        <Share2 />
        Share
      </DropdownMenuItem>
    </>
  );
}

type MoreItemsProps = Pick<MoreMenuProps, "hasForm" | "onPick">;

function MoreItems({ hasForm, onPick }: Readonly<MoreItemsProps>) {
  return (
    <DropdownMenuContent align="end">
      <PhoneItems hasForm={hasForm} onPick={onPick} />
      <DropdownMenuItem disabled={!hasForm} onSelect={() => onPick("template")}>
        <Save />
        Save as Template
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        variant="destructive"
        disabled={!hasForm}
        onSelect={() => onPick("delete")}
      >
        <Trash2 />
        Delete
      </DropdownMenuItem>
    </DropdownMenuContent>
  );
}

type FormDialogsProps = {
  form: FormRecord;
  dialog: Dialog;
  onClose: () => void;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
};

/** The dialogs the menu opens. */
function MenuDialogs({ form, dialog, onClose }: Readonly<FormDialogsProps>) {
  return (
    <>
      <SaveAsTemplateDialog
        formId={form.id}
        formName={form.name}
        open={dialog === "template"}
        onOpenChange={(open) => !open && onClose()}
      />
      <DeleteFormConfirm
        form={form}
        open={dialog === "delete"}
        onClose={onClose}
      />
    </>
  );
}

/** The dialogs that need the form itself. */
function FormDialogs(props: Readonly<FormDialogsProps>) {
  const { form, dialog, onClose, menuButtonRef } = props;
  return (
    <>
      <FormPreviewDialog
        formId={form.id}
        summary={form.preview}
        menuButtonRef={menuButtonRef}
        open={dialog === "preview"}
        onOpenChange={(open) => !open && onClose()}
      />
      <MenuDialogs {...props} />
    </>
  );
}

/**
 * Record actions for every form page: Design is the one primary. Preview and Share are beside it
 * from `md` up and in the menu below that, with Save as template and Delete. Copy link is always
 * shown.
 */
export function FormRecordActions({
  formId,
  from,
  share,
  form,
}: Readonly<RecordActionsProps>) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const close = () => setDialog(null);
  return (
    <div className="flex items-center gap-2">
      <PreviewButton
        onPreview={form ? () => setDialog("preview") : undefined}
      />
      <ShareActions
        formId={formId}
        share={share}
        onShare={() => setDialog("share")}
      />
      <FormDesignButton formId={formId} from={from} variant="default" />
      <MoreMenu
        buttonRef={moreButtonRef}
        hasForm={Boolean(form)}
        onPick={setDialog}
      />
      <ShareDialog
        formId={formId}
        share={share}
        menuButtonRef={moreButtonRef}
        open={dialog === "share"}
        onOpenChange={(open) => !open && close()}
      />
      {form ? (
        <FormDialogs
          form={form}
          dialog={dialog}
          onClose={close}
          menuButtonRef={moreButtonRef}
        />
      ) : null}
    </div>
  );
}
