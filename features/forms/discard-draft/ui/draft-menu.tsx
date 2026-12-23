"use client";

import { MoreHorizontal } from "lucide-react";
import type { RefObject } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type DraftMenuProps = {
  trigger: RefObject<HTMLButtonElement | null>;
  /** Asked when the menu opens: being offline does not render the designer again. */
  blockedBy: () => string | undefined;
  onDiscard: () => void;
};

function DiscardItem({
  blockedBy,
  onDiscard,
}: Readonly<Omit<DraftMenuProps, "trigger">>) {
  const reason = blockedBy();
  return (
    <DropdownMenuItem
      variant="destructive"
      // Not `disabled`: the keyboard has to reach the reason.
      aria-disabled={!!reason}
      className="max-w-64 aria-disabled:opacity-60"
      onSelect={(event) => {
        if (reason) event.preventDefault();
        else onDiscard();
      }}
    >
      <span>
        Discard changes…
        {reason && (
          <span className="block text-xs text-muted-foreground">{reason}</span>
        )}
      </span>
    </DropdownMenuItem>
  );
}

/** What an author can do with the draft besides publishing it. */
export function DraftMenu({ trigger, ...item }: Readonly<DraftMenuProps>) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={trigger}
          variant="outline"
          size="icon"
          aria-label="Draft actions"
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DiscardItem {...item} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
