import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/common/loading-state";

export interface JsonTabLoadingProps {
  visible: boolean;
  onCancel: () => void;
}

const OVERLAY_CLASS =
  "absolute inset-0 z-10 flex cursor-wait items-center justify-center bg-background/60";

/** Makes the overlay's siblings inert and focuses its button; returns the undo. */
function coverSiblings(overlay: HTMLElement): () => void {
  const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const covered = Array.from(overlay.parentElement?.children ?? []).filter(
    (element) => element !== overlay && !element.hasAttribute("inert"),
  );
  for (const element of covered) element.setAttribute("inert", "");
  overlay.querySelector("button")?.focus();
  return () => {
    for (const element of covered) element.removeAttribute("inert");
    if (returnFocus?.isConnected) returnFocus.focus();
  };
}

/** While visible, keyboard and screen reader users stay in the overlay, not the Creator under it. */
function useCoverSiblings(visible: boolean) {
  const overlayRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!visible || !overlayRef.current) return;
    return coverSiblings(overlayRef.current);
  }, [visible]);
  return overlayRef;
}

/**
 * Covers the Creator while the JSON Editor tab waits for Monaco, so the author does not
 * edit a tab that is about to be left. Cancel stays on the current tab.
 */
export function JsonTabLoading({ visible, onCancel }: Readonly<JsonTabLoadingProps>) {
  const overlayRef = useCoverSiblings(visible);
  if (!visible) return null;
  return (
    <div ref={overlayRef} className={OVERLAY_CLASS}>
      <LoadingState label="Loading the JSON editor...">
        <Button variant="outline" size="sm" className="cursor-pointer" onClick={onCancel}>
          Cancel
        </Button>
      </LoadingState>
    </div>
  );
}
