"use client";

import { ChevronDown, EllipsisVertical } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ReasonedMenuItem } from "../../ui/reasoned-menu-item";

type DraftMenuProps = {
  trigger: RefObject<HTMLButtonElement | null>;
  blockedBy: () => string | undefined;
  /** Absent when the author has no draft of their own to throw away. */
  onDiscard?: () => void;
  /** Items above Discard. */
  children?: ReactNode;
  /** Something the menu holds needs the author: marked with a dot on a phone. */
  hasAlert?: boolean;
  onOpenChange?: () => void;
};

/** What an author can do with the draft besides publishing it. */
export function DraftMenu({
  trigger,
  blockedBy,
  onDiscard,
  children,
  hasAlert,
  onOpenChange,
}: Readonly<DraftMenuProps>) {
  return (
    <DropdownMenu onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          ref={trigger}
          size="icon"
          aria-label="Draft actions"
          aria-description={hasAlert ? "Needs your attention" : undefined}
          // On a phone it is the header's own "more" button, not half of Publish.
          className="max-md:relative max-md:size-11 max-md:bg-transparent max-md:text-foreground max-md:hover:bg-accent md:rounded-l-none md:border-l md:border-primary-foreground/30"
        >
          <ChevronDown className="max-md:hidden" />
          <EllipsisVertical className="md:hidden" />
          {hasAlert && (
            <span
              aria-hidden="true"
              className="absolute top-1.5 right-1.5 size-2 rounded-full bg-warning"
            />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {children}
        {onDiscard && (
          <ReasonedMenuItem
            variant="destructive"
            reason={blockedBy}
            onSelect={onDiscard}
          >
            Discard changes…
          </ReasonedMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
