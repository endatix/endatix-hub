"use client";

import { UserRoundPen } from "lucide-react";
import { Button } from "@/components/ui/button";

type EditingNoticeProps = {
  /** Who else is editing. */
  name: string | undefined;
  isWatching: boolean;
  isTakingOver: boolean;
  onTakeOver: () => void;
};

/** Says who else is editing the form. The status stays mounted, so a screen reader hears each change. */
export function EditingNotice({
  name,
  isWatching,
  isTakingOver,
  onTakeOver,
}: Readonly<EditingNoticeProps>) {
  return (
    <div
      data-slot="editing-notice"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-info-border bg-info-background px-6 text-sm text-info-foreground has-[p]:border-b has-[p]:py-2"
    >
      <div role="status" className="flex min-w-0 flex-1 items-center gap-3">
        {name && (
          <>
            <UserRoundPen
              aria-hidden="true"
              className="size-4 shrink-0 text-info"
            />
            <p className="min-w-0 break-words">
              <strong className="font-medium">{name} is editing.</strong>{" "}
              {isWatching
                ? "You see the draft as it was when it opened here. Take over to edit the last saved one."
                : "If you both change the draft, you choose which version to keep."}
            </p>
          </>
        )}
      </div>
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
