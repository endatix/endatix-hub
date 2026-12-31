"use client";

import type { RefObject } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { useDisclosure, WhatChanged } from "../publish-form/ui/what-changed";

type Props = {
  owner: DesignerOwner;
  head: FormDraft;
  /** Edits the saved draft lacks. */
  isUnsaved: boolean;
  /** Where the dialog was asked from, and returns to. */
  trigger: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
};

function Changes({
  owner,
  head,
  isUnsaved,
}: Readonly<Pick<Props, "owner" | "head" | "isUnsaved">>) {
  const disclosure = useDisclosure(true);
  return (
    <WhatChanged
      owner={owner}
      draft={head}
      hasUnsavedChanges={isUnsaved}
      disclosure={disclosure}
    />
  );
}

export default function ViewChangesDialog({
  owner,
  head,
  isUnsaved,
  trigger,
  onClose,
}: Readonly<Props>) {
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          trigger.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Changes</DialogTitle>
          <DialogDescription>
            What publishing the draft would change for respondents.
          </DialogDescription>
        </DialogHeader>
        <Changes
          key={`${head.version}:${head.baselineToken ?? ""}`}
          owner={owner}
          head={head}
          isUnsaved={isUnsaved}
        />
      </DialogContent>
    </Dialog>
  );
}
