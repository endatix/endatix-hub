import type { ComponentProps, ReactNode } from "react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

type Props = {
  /** Why the author cannot do this now; the item stays reachable and says so. */
  reason: string | undefined;
  variant?: ComponentProps<typeof DropdownMenuItem>["variant"];
  onSelect: () => void;
  children: ReactNode;
};

export function ReasonedMenuItem({
  reason,
  variant,
  onSelect,
  children,
}: Readonly<Props>) {
  return (
    <DropdownMenuItem
      variant={variant}
      // Not `disabled`: the keyboard has to reach the reason.
      aria-disabled={!!reason}
      className="max-w-64 aria-disabled:opacity-60"
      onSelect={(event) => {
        if (reason) event.preventDefault();
        else onSelect();
      }}
    >
      <span>
        {children}
        {reason && (
          <span className="block text-xs text-muted-foreground">{reason}</span>
        )}
      </span>
    </DropdownMenuItem>
  );
}
