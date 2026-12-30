"use client";
import { useCallback, useEffect, useRef, type RefObject } from "react";

type Retry = () => Promise<void>;
type Latest<T> = { read: () => Promise<T>; receive: (value: T) => void };

/** Runs `read` unless the tab is hidden; a call during a read joins it. A failed read waits for the next return. */
function singleFlight(read: () => Promise<void>) {
  let running: Promise<void> | undefined;
  return function tick(): Promise<void> {
    if (running) return running;
    if (document.visibilityState === "hidden") return Promise.resolve();
    running = read()
      .catch(() => {
        // The next focus or visibility change reads again.
      })
      .finally(() => {
        running = undefined;
      });
    return running;
  };
}

/** Reads when the tab shows again or the window takes focus; never on a timer. */
function onReturn(read: () => Promise<void>) {
  const tick = singleFlight(read);
  const listen = () => void tick();
  document.addEventListener("visibilitychange", listen);
  window.addEventListener("focus", listen);
  const stop = () => {
    document.removeEventListener("visibilitychange", listen);
    window.removeEventListener("focus", listen);
  };
  return { tick, stop };
}

const idle: Retry = async () => {};

/** Starts a watch and returns its cleanup; a reply that lands after cleanup is dropped. */
function watch<T>(latest: RefObject<Latest<T>>, retry: RefObject<Retry>) {
  let live = true;
  const reads = onReturn(async () => {
    const value = await latest.current.read();
    if (live) latest.current.receive(value);
  });
  retry.current = reads.tick;
  return () => {
    live = false;
    retry.current = idle;
    reads.stop();
  };
}

/**
 * Reads again when the author comes back to the tab: on `visibilitychange` to visible and on
 * window `focus`. Not on mount (the page loaded the value) and not on an interval of its own: a
 * caller that needs either uses the returned read-now call. One read at a time, and a late reply
 * from a previous watch is ignored.
 */
export function useReadOnFocus<T>(
  key: string | null,
  read: () => Promise<T>,
  receive: (value: T) => void,
) {
  const latest = useRef<Latest<T>>({ read, receive });
  const retry = useRef<Retry>(idle);
  useEffect(() => {
    latest.current = { read, receive };
  });
  useEffect(() => (key ? watch(latest, retry) : undefined), [key]);
  return useCallback(() => retry.current(), []);
}
