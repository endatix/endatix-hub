"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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

/** What `settled` answers, or `false` when that takes longer than leaving should. */
function inTime(settled: Promise<boolean>): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), LEAVE_WAIT_MS);
  });
  return Promise.race([settled, late]).finally(() => clearTimeout(timer));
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
 * Leaves the designer only once its edits are saved, or the author agrees to lose them: by Back,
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
      const isSaved = await inTime(settle()).catch(() => false);
      isRunning.current = false;
      if (signal().aborted) return;
      setIsLeaving(false);
      if (isSaved || globalThis.window.confirm(questionOf(risk()))) go();
    },
    [settle, risk, signal],
  );

  useEffect(() => {
    if (!isUnsaved) return;
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = ""; // Required for Chrome
    };
    globalThis.window.addEventListener("beforeunload", ask);
    return () => globalThis.window.removeEventListener("beforeunload", ask);
  }, [isUnsaved]);

  const isAtRisk = isUnsaved || isStarting;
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

  return { isLeaving, leave };
}
