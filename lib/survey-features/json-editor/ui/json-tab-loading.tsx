import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";

export interface JsonTabLoadingProps {
  visible: boolean;
  onCancel: () => void;
}

/** Makes the overlay's siblings inert and moves focus into it; returns the undo. */
function trapFocus(
  overlay: HTMLElement,
  cancel: HTMLElement | null,
): () => void {
  const returnFocus =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  const covered = Array.from(overlay.parentElement?.children ?? []).filter(
    (element) => element !== overlay && !element.hasAttribute("inert"),
  );
  for (const element of covered) element.setAttribute("inert", "");
  cancel?.focus();
  return () => {
    for (const element of covered) element.removeAttribute("inert");
    if (returnFocus?.isConnected) returnFocus.focus();
  };
}

/**
 * Covers the Creator while the JSON Editor tab waits for Monaco, so the author does not
 * edit a tab that is about to be left. Cancel stays on the current tab.
 */
export function JsonTabLoading({
  visible,
  onCancel,
}: Readonly<JsonTabLoadingProps>) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!visible || !overlayRef.current) return;
    return trapFocus(overlayRef.current, cancelRef.current);
  }, [visible]);

  if (!visible) return null;
  return (
    <div
      ref={overlayRef}
      className="absolute inset-0 z-10 flex cursor-wait items-center justify-center bg-background/60"
    >
      <div className="flex flex-col items-center gap-4">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        <output className="text-muted-foreground">
          Loading the JSON editor...
        </output>
        <Button
          ref={cancelRef}
          variant="outline"
          size="sm"
          className="cursor-pointer"
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}
