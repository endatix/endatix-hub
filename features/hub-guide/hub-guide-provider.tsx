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
import { recordSeenEditionAction } from "./record-seen-edition.action";
import { describeTour, newestEdition, type TourState } from "./tour-state";
import type { HubGuide, ReleaseEdition } from "./types";

interface HubGuideContextValue extends TourState {
  /** The one popup that is open. One value, so two can never open together. */
  popup: "tour" | null;
  /** False while no release has news: nothing offers the tour. */
  hasTour: boolean;
  /** What the person had seen when the tour opened, since opening counts as seen. */
  seenBefore: number | null;
  openTour: () => void;
  closePopup: () => void;
}

const HubGuideContext = createContext<HubGuideContextValue>({
  popup: null,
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
  guide: Promise<HubGuide | null>;
  releases: readonly ReleaseEdition[];
  children: ReactNode;
}

export function HubGuideProvider({
  guide: guidePromise,
  releases,
  children,
}: Readonly<HubGuideProviderProps>) {
  const newest = newestEdition(releases);
  const { guide, markSeen } = useSeenEdition(guidePromise, newest);
  const [popup, setPopup] = useState<"tour" | null>(null);
  const [seenBefore, setSeenBefore] = useState<number | null>(null);
  const { unseen, opensByItself } = describeTour(guide, releases);
  const seen = guide?.seenEdition ?? null;

  const openTour = useCallback(() => {
    setSeenBefore(seen);
    setPopup("tour");
    markSeen();
  }, [seen, markSeen]);
  const closePopup = useCallback(() => setPopup(null), []);

  const value = useMemo(
    () => ({
      popup,
      hasTour: releases.length > 0,
      unseen,
      opensByItself,
      seenBefore,
      openTour,
      closePopup,
    }),
    [popup, releases, unseen, opensByItself, seenBefore, openTour, closePopup],
  );
  return <HubGuideContext value={value}>{children}</HubGuideContext>;
}

/** The person's guide, with the newest edition seen on this page even when it could not be saved. */
function useSeenEdition(
  guidePromise: Promise<HubGuide | null>,
  newest: number,
) {
  const [stored, setStored] = useState<HubGuide | null>(null);
  const [seenHere, setSeenHere] = useState<number | null>(null);
  const guide = useMemo(() => withSeen(stored, seenHere), [stored, seenHere]);

  useEffect(() => {
    let current = true;
    const keep = (value: HubGuide | null) => current && setStored(value);
    guidePromise.then(keep, () => keep(null));
    return () => {
      current = false;
    };
  }, [guidePromise]);

  const seen = guide ? guide.seenEdition : undefined;
  const markSeen = useCallback(() => {
    // Undefined: this session has no guide to write to.
    if (seen === undefined || (seen !== null && seen >= newest)) return;
    setSeenHere(newest);
    // A failed write is only kept for this page; the next load asks again.
    recordSeenEditionAction(newest).catch(() => {});
  }, [seen, newest]);

  // A new person starts at the newest edition, so the next release is the first they are told about.
  useEffect(() => {
    if (seen === null) markSeen();
  }, [seen, markSeen]);

  return { guide, markSeen };
}

function withSeen(
  guide: HubGuide | null,
  seenHere: number | null,
): HubGuide | null {
  if (!guide || seenHere === null) return guide;
  return { ...guide, seenEdition: Math.max(guide.seenEdition ?? 0, seenHere) };
}
