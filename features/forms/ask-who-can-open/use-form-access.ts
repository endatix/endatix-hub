"use client";

import { useMemo, useRef } from "react";
import { fetchWhoCanOpen, type WhoCanOpen } from "./who-can-open";

/** Who can open the form, for as long as its page is open: whatever is saved or read reaches the page. */
export type FormAccessSource = {
  /** `null` when it could not be read. When a later read starts meanwhile, its answer counts. */
  read: () => Promise<WhoCanOpen | null>;
  /** Tells the page what was saved. */
  saved: (isPublic: boolean) => void;
};

/** The one way to read who can open the form; `onAccess` tells the page and must be stable. */
export function useFormAccess(
  formId: string,
  onAccess: (isPublic: boolean) => void,
): FormAccessSource {
  /** Only the latest read counts: an earlier one can be from before a save. */
  const latest = useRef<Promise<WhoCanOpen | null>>(undefined);
  return useMemo(
    () => ({
      read: () => {
        const mine: Promise<WhoCanOpen | null> = fetchWhoCanOpen(formId).then(
          async (now) => {
            if (latest.current === mine) {
              if (now) onAccess(now.access.isPublic);
              return now;
            }
            const newest = (await latest.current) ?? null;
            // Never call a public form private; an older "private" can be from before a save.
            if (!newest && now?.access.isPublic) onAccess(true);
            return newest;
          },
        );
        latest.current = mine;
        return mine;
      },
      saved: onAccess,
    }),
    [formId, onAccess],
  );
}
