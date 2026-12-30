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
  /** Asked when the menu opens: being offline does not render the designer again. */
  blockedBy: () => string | undefined;
  onDiscard: () => void;
  /** Items above Discard, built when the menu opens, as its own reason is. */
  children?: () => ReactNode;
};

function OtherItems({ render }: Readonly<{ render: () => ReactNode }>) {
  return render();
}

function DiscardItem({
  blockedBy,
  onDiscard,
}: Readonly<Pick<DraftMenuProps, "blockedBy" | "onDiscard">>) {
  return (
    <ReasonedMenuItem
      variant="destructive"
      reason={blockedBy()}
      onSelect={onDiscard}
    >
      Discard changes…
    </ReasonedMenuItem>
  );
}

/** What an author can do with the draft besides publishing it. */
export function DraftMenu({
  trigger,
  children,
  ...item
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
        {children && <OtherItems render={children} />}
        <DiscardItem {...item} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
