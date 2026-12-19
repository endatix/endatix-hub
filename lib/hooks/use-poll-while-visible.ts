"use client";
import { useEffect, useRef, type RefObject } from "react";

export const POLL_INTERVAL_MS = 2_000;

type Retry = () => Promise<void>;
type Latest<T> = { read: () => Promise<T>; receive: (value: T) => void };

function everyWhileVisible(read: () => Promise<void>) {
  let busy = false;
  async function tick() {
    if (busy || document.visibilityState === "hidden") return;
    busy = true;
    try {
      await read();
    } catch {
      // A failed read is retried on the next tick.
    } finally {
      busy = false;
    }
  }
  const timer = setInterval(tick, POLL_INTERVAL_MS);
  document.addEventListener("visibilitychange", tick);
  const stop = () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", tick);
  };
  return { tick, stop };
}

const idle: Retry = async () => {};

/** Starts a watch and returns its cleanup; a reply that lands after cleanup is dropped. */
function watch<T>(latest: RefObject<Latest<T>>, retry: RefObject<Retry>) {
  let live = true;
  const poll = everyWhileVisible(async () => {
    const value = await latest.current.read();
    if (live) latest.current.receive(value);
  });
  retry.current = poll.tick;
  return () => {
    live = false;
    retry.current = idle;
    poll.stop();
  };
}

/** Only one outstanding read, and a late response from a previous watch is ignored. */
export function usePollWhileVisible<T>(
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
  return () => retry.current();
}
