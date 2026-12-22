"use client";

import { useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SharePanel, type FormShare } from "@/features/forms/share-form";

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
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          copyButtonRef.current?.focus();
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
