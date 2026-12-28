import type { Release } from "./types";

/**
 * What the dialog shows, newest release first: everything the person has missed. With nothing
 * missed, the last major release and what came after it, so its pages can be found again.
 */
export function pickReleases(
  releases: readonly Release[],
  seenBefore: number | null,
): Release[] {
  const missed =
    seenBefore === null
      ? []
      : releases.filter(({ edition }) => edition > seenBefore);
  const lastMajor = releases.findLastIndex(({ major }) => major);
  // No major release yet gives -1, which is the newest one.
  const picked = missed.length > 0 ? missed : releases.slice(lastMajor);
  return picked.toReversed();
}
