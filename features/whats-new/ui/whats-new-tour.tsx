"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useHubGuide } from "@/features/hub-guide/hub-guide-provider";

const loadDialog = () => import("./whats-new-dialog");
const WhatsNewDialog = dynamic(
  // A tab older than the deployed build may not find the file: then there is just no dialog.
  () => loadDialog().catch(() => ({ default: () => null })),
  { ssr: false },
);

/**
 * Opens the tour once for someone who missed a major release. Rendered with the left menu, which
 * the form and template designers do not have, so it never opens over someone's work there.
 */
export function WhatsNewTour() {
  const { popup, seenBefore, closePopup } = useHubGuide();
  const isOpen = popup === "tour";
  const [wasOpened, setWasOpened] = useState(isOpen);
  if (isOpen && !wasOpened) setWasOpened(true);
  useOpenByItself();
  // Leaving for a page without the menu closes it, or it would come back on return.
  useEffect(() => closePopup, [closePopup]);

  // The dialog's code loads on the first opening, then stays for its closing animation.
  if (!wasOpened) return null;
  return (
    <WhatsNewDialog
      open={isOpen}
      seenBefore={seenBefore}
      onClose={closePopup}
    />
  );
}

/** Waits for the next page when something else is open: overlays never stack. */
function useOpenByItself() {
  const { opensByItself, openTour } = useHubGuide();
  const pathname = usePathname();
  useEffect(() => {
    if (!opensByItself) return;
    let isCurrent = true;
    loadDialog().then(
      () => isCurrent && !isOverlayOpen() && openTour(),
      () => {},
    );
    return () => {
      isCurrent = false;
    };
  }, [opensByItself, openTour, pathname]);
}

const isOverlayOpen = () =>
  document.querySelector('[role="dialog"], [role="alertdialog"]') !== null;
