"use client";

import { useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { FormShare } from "../form-access";
import { SharePanel } from "./share-panel";

interface ShareDialogProps {
  formId: string;
  share: FormShare;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ShareDialog({
  formId,
  share,
  open,
  onOpenChange,
}: Readonly<ShareDialogProps>) {
  const copyButtonRef = useRef<HTMLButtonElement>(null);
  // The dialog has no Radix trigger, so it remembers where the keyboard came from itself.
  const openerRef = useRef<Element | null>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          openerRef.current = document.activeElement;
          copyButtonRef.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (openerRef.current instanceof HTMLElement) {
            openerRef.current.focus();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Share form</DialogTitle>
          <DialogDescription>
            Send the link, show the QR code, or embed the form on a web page.
          </DialogDescription>
        </DialogHeader>
        <SharePanel
          formId={formId}
          share={share}
          copyButtonRef={copyButtonRef}
          onNavigate={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
