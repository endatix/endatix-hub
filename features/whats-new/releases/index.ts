import type { Release } from "../types";

/**
 * Every release with news, oldest first: one file per release in this folder. Editions count
 * up from 1 and never change, because each person's record holds the newest one they have seen.
 */
export const RELEASES: readonly Release[] = [];
