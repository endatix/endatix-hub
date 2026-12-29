"use client";

import { useMemo, useRef } from "react";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { fetchWhoCanOpen, type WhoCanOpen } from "./who-can-open";

/** Who can open the form, for as long as its page is open: whatever is saved or read reaches the page. */
export type FormAccessSource = {
  /** `null` when it could not be read. When a later read starts meanwhile, its answer counts. */
  read: () => Promise<WhoCanOpen | null>;
  /** Why the last read was turned away, if it was. */
  refusal: () => string | undefined;
  /** Tells the page what was saved. */
  saved: (isPublic: boolean) => void;
};

/** The one way to read who can open the form; `onAccess` tells the page. Both must be stable. */
export function useFormAccess(
  owner: DesignerOwner,
  onAccess: (isPublic: boolean) => void,
): FormAccessSource {
  /** Only the latest read counts: an earlier one can be from before a save. */
  const latest = useRef<Promise<WhoCanOpen | null>>(undefined);
  const refusal = useRef<string>(undefined);
  return useMemo(
    () => ({
      read: () => {
        const mine: Promise<WhoCanOpen | null> = fetchWhoCanOpen(owner).then(
          async ({ now, refusal: why }) => {
            if (latest.current === mine) {
              refusal.current = why;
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
      refusal: () => refusal.current,
      saved: onAccess,
    }),
    [owner, onAccess],
  );
}
