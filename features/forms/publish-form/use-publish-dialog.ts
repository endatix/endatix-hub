"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { FormPublication } from "@/lib/endatix-api/forms/publication-types";
import { asksAboutSavedDraft, FAILED, type PublishView } from "./publish-view";

/** The dialog's step and whether it is open; `isShown` tells a publish that ends later. */
export function usePublishDialog(
  isShown: RefObject<boolean>,
  isPaused: boolean,
) {
  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState<PublishView>({ step: "confirm" });
  const show = useCallback(
    (shown: boolean) => {
      isShown.current = shown;
      setIsOpen(shown);
    },
    [isShown],
  );
  const open = useCallback(() => {
    setView((shown) =>
      shown.step === "publishing" ? shown : { step: "confirm" },
    );
    show(true);
  }, [show]);
  /** Closes it, ready to confirm again. */
  const dismiss = useCallback(() => {
    show(false);
    setView({ step: "confirm" });
  }, [show]);
  const stopAsking = useEffectEvent(() => {
    if (asksAboutSavedDraft(view)) dismiss();
  });
  useEffect(() => {
    if (isPaused) stopAsking();
  }, [isPaused]);
  const showStatus = useCallback(
    (status: FormPublication["status"]) =>
      setView((shown) =>
        shown.step === "publishing" ? { ...shown, status } : shown,
      ),
    [],
  );
  return { isOpen, view, setView, show, showStatus, open, dismiss };
}

/** Runs one publish at a time: a second click before the dialog changes does nothing. */
export function useOnePublish(setView: (view: PublishView) => void) {
  const isRunning = useRef(false);
  return useCallback(
    async (work: () => Promise<void>) => {
      if (isRunning.current) return;
      isRunning.current = true;
      setView({ step: "publishing" });
      try {
        await work();
      } catch {
        setView({ step: "failed", message: FAILED });
      } finally {
        isRunning.current = false;
      }
    },
    [setView],
  );
}
