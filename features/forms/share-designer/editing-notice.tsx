"use client";

import { UserRoundPen } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

type EditingNoticeProps = {
  /** Who else is editing. */
  name: string | undefined;
  isWatching: boolean;
  /** The designer was read-only and can be edited now. */
  hasOpened: boolean;
  isTakingOver: boolean;
  onTakeOver: () => void;
};

/** Says who else is editing the form. The status stays mounted, so a screen reader hears each change. */
export function EditingNotice({
  name,
  isWatching,
  hasOpened,
  isTakingOver,
  onTakeOver,
}: Readonly<EditingNoticeProps>) {
  const isShown = isWatching || !!name;
  // Once someone else was named over an editable designer, their leaving does not open it anew.
  const [wasNamedSince, setWasNamedSince] = useState(false);
  if (!isWatching && name && !wasNamedSince) setWasNamedSince(true);
  return (
    <div
      data-slot="editing-notice"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-info-border bg-info-background px-6 text-sm text-info-foreground has-[strong]:border-b has-[strong]:py-2"
    >
      <output className="flex min-w-0 flex-1 items-center gap-3">
        {isShown && (
          <>
            <UserRoundPen
              aria-hidden="true"
              className="size-4 shrink-0 text-info"
            />
            <span className="min-w-0 break-words">
              <strong className="font-medium">
                {name ? `${name} is editing.` : "Nobody else is editing now."}
              </strong>{" "}
              {isWatching
                ? "You see the draft as it was when it opened here. Take over to edit the last saved one."
                : "If you both change the draft, you choose which version to keep."}
            </span>
          </>
        )}
        {!isShown && hasOpened && !wasNamedSince && (
          <span className="sr-only">You can edit this form now.</span>
        )}
      </output>
      {isWatching && (
        <Button
          size="sm"
          variant="outline"
          aria-disabled={isTakingOver}
          className="text-foreground aria-disabled:opacity-50"
          onClick={onTakeOver}
        >
          {isTakingOver ? "Taking over…" : "Take over"}
        </Button>
      )}
    </div>
  );
}
