"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useUnmountSignal } from "../publish-form/use-unmount-signal";

const LEAVE_WAIT_MS = 5_000;
const QUESTION = "There are unsaved changes. Are you sure you want to leave?";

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

type LeaveOptions = {
  /** Something has not reached the server, or never will without the author. */
  isUnsaved: boolean;
  /** Sends what is left; `false` when something stays unsaved. */
  settle: () => Promise<boolean>;
};

/**
 * Leaves the designer only once its edits are saved, or the author agrees to lose them: by Back,
 * by any link in the Hub, and by closing or reloading the tab, where a browser can only ask.
 */
export function useLeaveDesigner({ isUnsaved, settle }: LeaveOptions) {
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
      if (isSaved || globalThis.window.confirm(QUESTION)) go();
    },
    [settle, signal],
  );

  useEffect(() => {
    if (!isUnsaved) return;
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = ""; // Required for Chrome
    };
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
    globalThis.window.addEventListener("beforeunload", ask);
    document.addEventListener("click", follow, true);
    return () => {
      globalThis.window.removeEventListener("beforeunload", ask);
      document.removeEventListener("click", follow, true);
    };
  }, [isUnsaved, leave]);

  return { isLeaving, leave };
}
