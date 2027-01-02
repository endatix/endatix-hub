import type { ReactNode } from "react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

type Props = {
  /**
   * Why the author cannot do this now; the item stays reachable and says so. Asked as the open menu
   * renders: being offline does not render the designer again.
   */
  reason: () => string | undefined;
  variant?: "default" | "destructive";
  onSelect: () => void;
  children: ReactNode;
};

export function ReasonedMenuItem({
  reason,
  variant,
  onSelect,
  children,
}: Readonly<Props>) {
  const why = reason();
  return (
    <DropdownMenuItem
      variant={variant}
      // Not `disabled`: the keyboard has to reach the reason.
      aria-disabled={!!why}
      className="max-w-64 aria-disabled:opacity-60 max-md:min-h-11"
      onSelect={(event) => {
        if (why) event.preventDefault();
        else onSelect();
      }}
    >
      <span>
        {children}
        {why && (
          <span className="block text-xs text-muted-foreground">{why}</span>
        )}
      </span>
    </DropdownMenuItem>
  );
}
