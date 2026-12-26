"use client";

import { useEffect, useState } from "react";

export type AfterPublishChunk = typeof import("./ui/after-publish-chunk");

/** `null`: it could not load, as after a Hub update. */
const loadChunk = (): Promise<AfterPublishChunk | null> =>
  import("./ui/after-publish-chunk").catch(() => null);

/** Loads what follows a publish once one starts, so it is there for the receipt. */
export function useAfterPublishChunk(isNeeded: boolean) {
  const [chunk, setChunk] = useState<AfterPublishChunk | null>();
  useEffect(() => {
    if (!isNeeded) return;
    let isCurrent = true;
    void loadChunk().then((loaded) => {
      if (isCurrent) setChunk(loaded);
    });
    return () => {
      isCurrent = false;
    };
  }, [isNeeded]);
  return chunk;
}
