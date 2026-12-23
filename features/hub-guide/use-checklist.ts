"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSidebar } from "@/components/ui/sidebar";
import { Result } from "@/lib/result";
import { changeHubGuideAction } from "./change-hub-guide.action";
import { describeChecklist } from "./checklist-state";
import type { FirstStep, HubGuide } from "./types";

/** The "Get started" checklist: when it shows, and what the person does with it. */
export function useChecklist(
  stored: HubGuide | null,
  readAgain: () => Promise<HubGuide | null>,
) {
  const [isPutAway, setPutAway] = useState(false);
  const [wasShown, setWasShown] = useState(false);
  const { toDo, finished, isNeverNeeded, setFinished } = useStepsNow(
    stored,
    wasShown,
  );
  const steps = stored === null || isPutAway ? null : (finished ?? toDo);
  if (steps && !wasShown) setWasShown(true);

  useOpenMenuOnce(stored?.seenEdition === null && steps !== null);
  useReadOnNavigation(steps !== null && !finished, readAgain);

  const dismiss = useCallback(() => {
    setPutAway(true);
    putAway();
  }, []);
  /** False when it could not be brought back. */
  const show = useCallback(async () => {
    const guide = (await change(false)) ? await readAgain() : null;
    if (!guide?.checklist?.length) return false;
    setFinished(null);
    setPutAway(false);
    // Also when every step was done before the first look: the person asked for it now.
    setWasShown(true);
    return true;
  }, [readAgain, setFinished]);

  return { steps, wasShown, isNeverNeeded, dismiss, show };
}

/** Keeps the finished steps: once they were seen, the record says that the checklist is put away. */
function useStepsNow(stored: HubGuide | null, wasShown: boolean) {
  const [finished, setFinished] = useState<FirstStep[] | null>(null);
  const now = describeChecklist(stored, wasShown);
  if (now.finished && !finished) setFinished(now.finished);
  return { ...now, finished, setFinished };
}

// A failed write is only kept for this page; the next load shows the checklist again.
export const putAway = () => void change(true);

const change = (checklistDismissed: boolean) =>
  changeHubGuideAction({ checklistDismissed }).then(
    Result.isSuccess,
    () => false,
  );

/** The menu starts closed for a new person, so nobody would see the checklist in it. */
function useOpenMenuOnce(isWanted: boolean) {
  const { setOpen } = useSidebar();
  const hasOpened = useRef(false);
  useEffect(() => {
    if (!isWanted || hasOpened.current) return;
    hasOpened.current = true;
    setOpen(true);
  }, [isWanted, setOpen]);
}

/** Steps are done on other pages, so going to the next one is when a tick can be missing. */
function useReadOnNavigation(isWanted: boolean, read: () => unknown) {
  const pathname = usePathname();
  const lastPathname = useRef(pathname);
  useEffect(() => {
    if (lastPathname.current === pathname) return;
    lastPathname.current = pathname;
    if (isWanted) read();
  }, [pathname, isWanted, read]);
}
