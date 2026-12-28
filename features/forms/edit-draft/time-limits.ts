import type { WriteResult } from "@/lib/survey-features/draft-autosave/controller";

/**
 * For the server action that saves or discards a draft. Longer than the 30 s the API gives a database
 * command, so its own answer comes first, and shorter than the browser's limit. The browser sends one
 * server action at a time: the next one waits for this one.
 */
export const ANSWER_WITHIN_MS = 45_000;

/** For the browser. The largest save, 20 MB, takes 53 s to send at 3 Mbit/s. */
export const SENT_WITHIN_MS = 60_000;

/** The write may still have reached the draft. */
export const NO_ANSWER = {
  kind: "offline",
  message: "The server did not answer in time.",
} satisfies WriteResult;
