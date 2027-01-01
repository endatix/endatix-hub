"use client";

import type { ComponentProps, ReactNode } from "react";
import { toast } from "@/components/ui/toast";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { DraftMenu } from "../../discard-draft/ui/draft-menu";
import type { DesignerOwner } from "../../edit-draft/designer-access.server";
import { ReasonedMenuItem } from "../reasoned-menu-item";
import { loadDetails } from "../../view-status/status-popover";
import { useLazyModule } from "../use-lazy-module";

type Props = Pick<ComponentProps<typeof DraftMenu>, "trigger" | "onDiscard"> & {
  publishButton: ReactNode;
  /** The author has a draft of their own to look at or throw away. */
  canAct: boolean;
  owner: DesignerOwner;
  head: FormDraft;
  isPublishing: boolean;
  /** Edits the saved draft lacks: the changes are read before the dialog has loaded. */
  isUnsaved: boolean;
  /** The changes are open; the designer holds its own dialogs back meanwhile. */
  isViewing: boolean;
  onViewingChange: (isViewing: boolean) => void;
  /** Why the draft cannot be compared or discarded now; publishing only stops discarding. */
  blockedBy: (isPublishing: boolean) => string | undefined;
  /** What a phone's header has no room for; absent wider. */
  phone?: { items: ReactNode; hasAlert: boolean; onOpenChange: () => void };
};

/** Publish, split: the button itself, and what else can be done with the draft. */
export function PublishMenu({
  publishButton,
  canAct,
  owner,
  head,
  isPublishing,
  isUnsaved,
  isViewing,
  onViewingChange,
  blockedBy,
  trigger,
  onDiscard,
  phone,
}: Readonly<Props>) {
  const Dialog = useLazyModule(loadDetails, isViewing, () => {
    if (!isViewing) return;
    onViewingChange(false);
    toast.error("Could not open the changes. Reload the page and try again.");
  })?.ViewChangesDialog;

  // A phone's menu also holds what anyone may do, such as Copy link.
  if (!canAct && !phone) return publishButton;
  return (
    <div className="flex items-center max-md:gap-1 md:[&>:first-child]:rounded-r-none md:[&>:first-child>button]:rounded-r-none">
      {publishButton}
      <DraftMenu
        trigger={trigger}
        blockedBy={() => blockedBy(isPublishing)}
        onDiscard={canAct ? onDiscard : undefined}
        hasAlert={phone?.hasAlert}
        onOpenChange={phone?.onOpenChange}
      >
        {phone?.items}
        {canAct && (
          <ReasonedMenuItem
            reason={() => blockedBy(false)}
            onSelect={() => onViewingChange(true)}
          >
            View changes
          </ReasonedMenuItem>
        )}
      </DraftMenu>
      {isViewing && Dialog && (
        <Dialog
          owner={owner}
          head={head}
          isUnsaved={isUnsaved}
          trigger={trigger}
          onClose={() => onViewingChange(false)}
        />
      )}
    </div>
  );
}
