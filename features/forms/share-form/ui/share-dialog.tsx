"use client";

import { useRef, type RefObject } from "react";
import {
  ResponsivePanel,
  ResponsivePanelBody,
  ResponsivePanelDescription,
  ResponsivePanelHeader,
  ResponsivePanelTitle,
} from "@/components/ui/responsive-panel";
import type { FormShare } from "../form-access";
import { SharePanel } from "./share-panel";

interface ShareDialogProps {
  formId: string;
  share: FormShare;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Gets the keyboard back when what opened the dialog is gone, such as a menu item. */
  menuButtonRef?: RefObject<HTMLButtonElement | null>;
}

/** Opens on Copy link, and gives the keyboard back to what opened it: there is no Radix trigger. */
function useShareDialogFocus(
  menuButtonRef?: RefObject<HTMLButtonElement | null>,
) {
  const copyButtonRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<Element | null>(null);

  const onOpenAutoFocus = (event: Event) => {
    event.preventDefault();
    openerRef.current = document.activeElement;
    copyButtonRef.current?.focus();
  };
  const onCloseAutoFocus = (event: Event) => {
    event.preventDefault();
    const opener = openerRef.current;
    const target = opener?.isConnected ? opener : menuButtonRef?.current;
    if (target instanceof HTMLElement) target.focus();
  };
  return { copyButtonRef, onOpenAutoFocus, onCloseAutoFocus };
}

export function ShareDialog({
  formId,
  share,
  open,
  onOpenChange,
  menuButtonRef,
}: Readonly<ShareDialogProps>) {
  const { copyButtonRef, ...focus } = useShareDialogFocus(menuButtonRef);
  return (
    <ResponsivePanel
      open={open}
      onOpenChange={onOpenChange}
      desktopType="simple"
      dialogContentClassName="max-h-[90vh] sm:max-w-2xl"
      {...focus}
    >
      <ResponsivePanelHeader>
        <ResponsivePanelTitle>Share form</ResponsivePanelTitle>
        <ResponsivePanelDescription>
          Send the link, show the QR code, or embed the form on a web page.
        </ResponsivePanelDescription>
      </ResponsivePanelHeader>
      <ResponsivePanelBody className="pt-0">
        <SharePanel
          formId={formId}
          share={share}
          copyButtonRef={copyButtonRef}
          onNavigate={() => onOpenChange(false)}
        />
      </ResponsivePanelBody>
    </ResponsivePanel>
  );
}
