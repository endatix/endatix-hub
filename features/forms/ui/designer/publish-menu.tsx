"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { toast } from "@/components/ui/toast";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { DraftMenu } from "../../discard-draft/ui/draft-menu";
import type { DesignerOwner } from "../../edit-draft/designer-access.server";
import { ReasonedMenuItem } from "../reasoned-menu-item";
import { useLazyModule } from "../use-lazy-module";

type Props = Pick<ComponentProps<typeof DraftMenu>, "trigger" | "onDiscard"> & {
  publishButton: ReactNode;
  /** The author has a draft of their own to look at or throw away. */
  canAct: boolean;
  owner: DesignerOwner;
  head: FormDraft;
  isPublishing: boolean;
  /** Why the draft cannot be compared or discarded now; publishing only stops discarding. */
  blockedBy: (isPublishing: boolean) => string | undefined;
};

const loadDialog = () => import("../../view-changes/view-changes-dialog");

/** Publish, split: the button itself, and what else can be done with the draft. */
export function PublishMenu({
  publishButton,
  canAct,
  owner,
  head,
  isPublishing,
  blockedBy,
  trigger,
  onDiscard,
}: Readonly<Props>) {
  const [isViewing, setIsViewing] = useState(false);
  const Dialog = useLazyModule(loadDialog, isViewing, () => {
    if (!isViewing) return;
    setIsViewing(false);
    toast.error("Could not open the changes. Reload the page and try again.");
  })?.default;

  if (!canAct) return publishButton;
  return (
    <div className="flex items-center [&>:first-child]:rounded-r-none [&>:first-child>button]:rounded-r-none">
      {publishButton}
      <DraftMenu
        trigger={trigger}
        blockedBy={() => blockedBy(isPublishing)}
        onDiscard={onDiscard}
      >
        {() => (
          <ReasonedMenuItem
            reason={blockedBy(false)}
            onSelect={() => setIsViewing(true)}
          >
            View changes
          </ReasonedMenuItem>
        )}
      </DraftMenu>
      {isViewing && Dialog && (
        <Dialog
          owner={owner}
          head={head}
          trigger={trigger}
          onClose={() => setIsViewing(false)}
        />
      )}
    </div>
  );
}
