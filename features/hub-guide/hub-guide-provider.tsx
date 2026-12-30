"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { changeHubGuideAction } from "./change-hub-guide.action";
import { describeTour, newestEdition, type TourState } from "./tour-state";
import type {
  FirstStep,
  HubGuide,
  HubGuideRead,
  ReleaseEdition,
} from "./types";
import { useChecklist } from "./use-checklist";
import { useStoredGuide } from "./use-stored-guide";

interface HubGuideContextValue extends TourState {
  /** The one thing that asks for attention. One value, so two can never open together. */
  popup: "checklist" | "tour" | null;
  /** The first steps to show. Null when there are none, or the person put them away. */
  checklist: FirstStep[] | null;
  /** The person may bring the checklist back. */
  canGetStarted: boolean;
  dismissChecklist: () => void;
  /** Call with the finished steps when they are on screen. */
  recordFinished: (steps: FirstStep[]) => void;
  /** False when it could not be brought back. */
  showChecklist: () => Promise<boolean>;
  /** False while no release has news: nothing offers the tour. */
  hasTour: boolean;
  /** What the person had seen when the tour opened, since opening counts as seen. */
  seenBefore: number | null;
  openTour: () => void;
  closePopup: () => void;
}

const HubGuideContext = createContext<HubGuideContextValue>({
  popup: null,
  checklist: null,
  canGetStarted: false,
  dismissChecklist: () => {},
  recordFinished: () => {},
  showChecklist: () => Promise.resolve(false),
  hasTour: false,
  unseen: false,
  opensByItself: false,
  seenBefore: null,
  openTour: () => {},
  closePopup: () => {},
});

export const useHubGuide = () => useContext(HubGuideContext);

interface HubGuideProviderProps {
  /** Not awaited by the layout: the read never delays a page. */
  guide: Promise<HubGuideRead>;
  releases: readonly ReleaseEdition[];
  children: ReactNode;
}

export function HubGuideProvider({
  guide: guidePromise,
  releases,
  children,
}: Readonly<HubGuideProviderProps>) {
  const { stored, readAgain } = useStoredGuide(guidePromise);
  const {
    steps: checklist,
    wasShown,
    isNeverNeeded,
    dismiss: dismissChecklist,
    recordFinished,
    show: showChecklist,
  } = useChecklist(stored, readAgain);
  const { guide, markSeen } = useSeenEdition(
    stored,
    newestEdition(releases),
    isNeverNeeded,
  );
  const [isTourOpen, setTourOpen] = useState(false);
  const [seenBefore, setSeenBefore] = useState<number | null>(null);
  const tour = describeTour(guide, releases);
  const { unseen } = tour;
  // The checklist wins. The tour then waits behind its badge, also after the checklist is put away.
  const opensByItself = tour.opensByItself && !wasShown;
  const seen = guide?.seenEdition ?? null;

  const openTour = useCallback(() => {
    setSeenBefore(seen);
    setTourOpen(true);
    markSeen();
  }, [seen, markSeen]);
  const closePopup = useCallback(() => setTourOpen(false), []);

  const waiting = checklist ? ("checklist" as const) : null;
  const popup = isTourOpen ? ("tour" as const) : waiting;
  const canGetStarted = guide?.canGetStarted ?? false;
  const value = useMemo(
    () => ({
      popup,
      checklist,
      canGetStarted,
      dismissChecklist,
      recordFinished,
      showChecklist,
      hasTour: releases.length > 0,
      unseen,
      opensByItself,
      seenBefore,
      openTour,
      closePopup,
    }),
    [
      popup,
      checklist,
      canGetStarted,
      dismissChecklist,
      recordFinished,
      showChecklist,
      releases,
      unseen,
      opensByItself,
      seenBefore,
      openTour,
      closePopup,
    ],
  );
  return <HubGuideContext value={value}>{children}</HubGuideContext>;
}

/** The person's guide, and the newest edition seen on this page even when it could not be saved. */
function useSeenEdition(
  stored: HubGuide | null,
  newest: number,
  isChecklistNeverNeeded: boolean,
) {
  const [seenHere, setSeenHere] = useState<number | null>(null);
  const markSeen = useCallback(() => setSeenHere(newest), [newest]);

  // A new person starts at the newest edition, so the next release is the first they are told about.
  const isNew = stored !== null && stored.seenEdition === null;
  const toRecord = seenHere ?? (isNew ? newest : null);
  // Also when the tour was opened before the guide arrived.
  useEffect(() => {
    if (!stored || toRecord === null) return;
    if (toRecord <= (stored.seenEdition ?? -1)) return;
    // A failed write is only kept for this page; the next load asks again.
    changeHubGuideAction({
      seenEdition: toRecord,
      // Else it would open by itself months later, when a form is deleted.
      ...(isChecklistNeverNeeded && { checklistDismissed: true }),
    }).catch(() => {});
  }, [stored, toRecord, isChecklistNeverNeeded]);

  const guide = useMemo(() => withSeen(stored, toRecord), [stored, toRecord]);
  return { guide, markSeen };
}

function withSeen(
  guide: HubGuide | null,
  seen: number | null,
): HubGuide | null {
  if (!guide || seen === null) return guide;
  return { ...guide, seenEdition: Math.max(guide.seenEdition ?? 0, seen) };
}
