"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { inTime } from "@/lib/utils/in-time";
import { useUnmountSignal } from "../publish-form/use-unmount-signal";

const LEAVE_WAIT_MS = 5_000;
const STARTING =
  "Publishing is still starting. If you leave now, the form may not go live.";
const UNSAVED = "There are unsaved changes.";

/** What leaving now would cost. */
function questionOf({ isStarting, isUnsaved }: LeaveRisk) {
  const reasons = [isStarting && STARTING, isUnsaved && UNSAVED];
  return [...reasons, "Are you sure you want to leave?"]
    .filter(Boolean)
    .join(" ");
}

/** The link a plain click follows in this tab to another page, if any. */
function linkOf(event: MouseEvent): HTMLAnchorElement | undefined {
  const hasModifier = [
    event.metaKey,
    event.ctrlKey,
    event.shiftKey,
    event.altKey,
  ].includes(true);
  if (event.button !== 0 || hasModifier) return undefined;
  const link = (event.target as Element).closest?.<HTMLAnchorElement>(
    "a[href]:not([download])",
  );
  return link && opensHere(link) ? link : undefined;
}

/** Whether the link replaces the designer with another page of the Hub. */
function opensHere(link: HTMLAnchorElement): boolean {
  return (
    ["", "_self"].includes(link.target) &&
    link.origin === location.origin &&
    link.pathname !== location.pathname
  );
}

type LeaveRisk = {
  /** Publish waits for the answer to its start. */
  isStarting: boolean;
  isUnsaved: boolean;
};

type LeaveOptions = {
  isStarting: boolean;
  /** Something has not reached the server, or never will without the author. */
  isUnsaved: boolean;
  /** Sends what is left and waits for a publish to start; `false` when something stays unsaved. */
  settle: () => Promise<boolean>;
  /** What is at risk now, also before React renders it. */
  risk: () => LeaveRisk;
};

/**
 * `settle`, for a caller that reloads right after it: the guard on closing the tab goes only once
 * React has rendered that all is saved, and until then the browser would still warn.
 */
function useSettleToReload(isAtRisk: boolean, settle: () => Promise<boolean>) {
  const isGuarded = useRef(isAtRisk);
  const waiting = useRef<(() => void)[]>([]);
  // Declared after the guard's own effect: React has removed it by the time this runs.
  useEffect(() => {
    isGuarded.current = isAtRisk;
    if (!isAtRisk) for (const go of waiting.current.splice(0)) go();
  }, [isAtRisk]);
  return useCallback(async () => {
    // Saved again after each wait: what the author did meanwhile counts as well.
    for (;;) {
      if (!(await settle())) return false;
      if (!isGuarded.current) return true;
      await new Promise<void>((go) => waiting.current.push(go));
    }
  }, [settle]);
}

/**
 * Leaves the designer only once its edits are saved, or the author agrees to leave them unsaved: by Back,
 * by any link in the Hub, and by closing or reloading the tab, where a browser can only ask.
 */
export function useLeaveDesigner({
  isUnsaved,
  isStarting,
  settle,
  risk,
}: LeaveOptions) {
  const [isLeaving, setIsLeaving] = useState(false);
  const isRunning = useRef(false);
  const signal = useUnmountSignal();

  const leave = useCallback(
    async (go: () => void) => {
      if (isRunning.current) return;
      isRunning.current = true;
      setIsLeaving(true);
      const isSaved = await inTime(settle(), LEAVE_WAIT_MS, false).catch(
        () => false,
      );
      isRunning.current = false;
      if (signal().aborted) return;
      setIsLeaving(false);
      if (isSaved || globalThis.window.confirm(questionOf(risk()))) go();
    },
    [settle, risk, signal],
  );

  const isAtRisk = isUnsaved || isStarting;
  useEffect(() => {
    if (!isAtRisk) return;
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = ""; // Required for Chrome
    };
    globalThis.window.addEventListener("beforeunload", ask);
    return () => globalThis.window.removeEventListener("beforeunload", ask);
  }, [isAtRisk]);

  useEffect(() => {
    if (!isAtRisk) return;
    let isFollowing = false;
    const follow = (event: MouseEvent) => {
      const link = isFollowing ? undefined : linkOf(event);
      if (!link) return;
      event.preventDefault();
      event.stopPropagation();
      void leave(() => {
        isFollowing = true;
        link.click();
        isFollowing = false;
      });
    };
    document.addEventListener("click", follow, true);
    return () => document.removeEventListener("click", follow, true);
  }, [isAtRisk, leave]);

  const settleToReload = useSettleToReload(isAtRisk, settle);
  return { isLeaving, leave, settleToReload };
}
