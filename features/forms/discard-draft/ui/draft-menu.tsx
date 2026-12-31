"use client";

import { ChevronDown } from "lucide-react";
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
  onDiscard: () => void;
  /** Items above Discard. */
  children?: ReactNode;
};

/** What an author can do with the draft besides publishing it. */
export function DraftMenu({
  trigger,
  blockedBy,
  onDiscard,
  children,
}: Readonly<DraftMenuProps>) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={trigger}
          size="icon"
          aria-label="Draft actions"
          className="rounded-l-none border-l border-primary-foreground/30"
        >
          <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {children}
        <ReasonedMenuItem
          variant="destructive"
          reason={blockedBy}
          onSelect={onDiscard}
        >
          Discard changes…
        </ReasonedMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
