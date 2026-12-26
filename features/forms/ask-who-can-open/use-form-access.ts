"use client";

import { useMemo, useRef } from "react";
import { fetchWhoCanOpen, type WhoCanOpen } from "./who-can-open";

/** Who can open the form, for as long as its page is open: whatever is saved or read reaches the page. */
export type FormAccessSource = {
  /** `null` when it could not be read, `undefined` when a later read took over. */
  read: () => Promise<WhoCanOpen | null | undefined>;
  /** Tells the page what was saved. */
  saved: (isPublic: boolean) => void;
};

/** The one way to read who can open the form; `onAccess` tells the page and must be stable. */
export function useFormAccess(
  formId: string,
  onAccess: (isPublic: boolean) => void,
): FormAccessSource {
  /** Only the latest read counts: an earlier one can be from before a save. */
  const reads = useRef(0);
  return useMemo(
    () => ({
      read: async () => {
        const mine = ++reads.current;
        const now = await fetchWhoCanOpen(formId);
        if (mine !== reads.current) return undefined;
        if (now) onAccess(now.access.isPublic);
        return now;
      },
      saved: onAccess,
    }),
    [formId, onAccess],
  );
}
