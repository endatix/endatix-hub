"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { withBasePath } from "@/lib/hosting";
import type { HubGuide } from "./types";

/** The guide the layout passed down, or a newer one from `readAgain`. */
export function useStoredGuide(guidePromise: Promise<HubGuide | null>) {
  const [stored, setStored] = useState<HubGuide | null>(null);
  const reading = useRef<AbortController>(undefined);

  useEffect(() => {
    let isCurrent = true;
    const keep = (value: HubGuide | null) => {
      if (!isCurrent) return;
      reading.current?.abort(); // it started before this one was read
      setStored(value);
    };
    guidePromise.then(keep, () => keep(null));
    return () => {
      isCurrent = false;
    };
  }, [guidePromise]);

  /** Null, and nothing changes, when it cannot be read or a later read took over. */
  const readAgain = useCallback(async () => {
    reading.current?.abort();
    const { signal } = (reading.current = new AbortController());
    const guide = await fetchGuide(signal);
    if (signal.aborted || !guide) return null;
    setStored(guide);
    return guide;
  }, []);

  return { stored, readAgain };
}

/** A route and not a server action: a tab runs its actions one at a time, and this must not hold one up. */
async function fetchGuide(signal: AbortSignal): Promise<HubGuide | null> {
  try {
    const response = await fetch(withBasePath("/api/hub/v0/hub-guide"), {
      signal,
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}
