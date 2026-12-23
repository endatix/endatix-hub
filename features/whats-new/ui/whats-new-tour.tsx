"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useHubGuide } from "@/features/hub-guide/hub-guide-provider";

const WhatsNewDialog = dynamic(() => import("./whats-new-dialog"), {
  ssr: false,
});

/**
 * Opens the tour once for someone who missed a major release. Rendered with the left menu, which
 * the form and template designers do not have, so it never opens over someone's work there.
 */
export function WhatsNewTour() {
  const { popup, opensByItself, seenBefore, openTour, closePopup } =
    useHubGuide();
  const isOpen = popup === "tour";
  const [wasOpened, setWasOpened] = useState(isOpen);
  if (isOpen && !wasOpened) setWasOpened(true);

  useEffect(() => {
    if (opensByItself) openTour();
  }, [opensByItself, openTour]);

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
