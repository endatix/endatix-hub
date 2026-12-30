import type { HubGuide, ReleaseEdition } from "./types";

export interface TourState {
  /** Something is new to this person: the menu entry has its badge. */
  unseen: boolean;
  opensByItself: boolean;
}

export function newestEdition(releases: readonly ReleaseEdition[]): number {
  return Math.max(0, ...releases.map(({ edition }) => edition));
}

/** A new person has nothing unseen: everything in the Hub is new to them. */
export function describeTour(
  guide: Pick<HubGuide, "seenEdition" | "canEditForms"> | null,
  releases: readonly ReleaseEdition[],
): TourState {
  const seen = guide?.seenEdition ?? null;
  const missed =
    seen === null ? [] : releases.filter(({ edition }) => edition > seen);
  return {
    unseen: missed.length > 0,
    opensByItself:
      guide?.canEditForms === true && missed.some(({ major }) => major),
  };
}
