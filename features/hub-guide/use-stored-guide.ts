"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { withBasePath } from "@/lib/hosting";
import type { HubGuide, HubGuideRead } from "./types";

/** The guide the layout passed down, or a newer one from `readAgain`. */
export function useStoredGuide(guidePromise: Promise<HubGuideRead>) {
  const [stored, setStored] = useState<HubGuide | null>(null);
  const startedReads = useRef(0);
  const newest = useRef<{ read: number; guide: HubGuide | null }>({
    read: 0,
    guide: null,
  });

  /** Reads can end in another order than they started: the one that started last wins. */
  const keep = useCallback((read: number, guide: HubGuide | null) => {
    if (read > newest.current.read) {
      newest.current = { read, guide };
      setStored(guide);
    }
    return newest.current.guide;
  }, []);

  useEffect(() => {
    const read = ++startedReads.current;
    guidePromise.then(
      (guide) => guide !== undefined && keep(read, guide),
      () => {},
    );
  }, [guidePromise, keep]);

  /** The newest guide. Null, and nothing changes, when it cannot be read. */
  const readAgain = useCallback(async () => {
    const read = ++startedReads.current;
    const guide = await fetchGuide();
    return guide ? keep(read, guide) : null;
  }, [keep]);

  return { stored, readAgain };
}

/** A route and not a server action: a tab runs its actions one at a time, and this must not hold one up. */
async function fetchGuide(): Promise<HubGuide | null> {
  try {
    const response = await fetch(withBasePath("/api/hub/v0/hub-guide"));
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}
