"use client";
import { useEffect, useRef } from "react";

export const POLL_INTERVAL_MS = 2_000;

function everyWhileVisible(read: () => Promise<void>) {
  let busy = false;
  async function tick() {
    if (busy || document.visibilityState === "hidden") return;
    busy = true;
    try {
      await read();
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
/** Only one outstanding read, and a late response from a previous watch is ignored. */
export function usePollWhileVisible<T>(
  key: string | null,
  read: () => Promise<T>,
  receive: (value: T) => void,
) {
  const latest = useRef({ read, receive });
  const retry = useRef<() => Promise<void>>(async () => {});
  latest.current = { read, receive };
  useEffect(() => {
    if (!key) return;
    let live = true;
    const poll = everyWhileVisible(async () => {
      const value = await latest.current.read();
      if (live) latest.current.receive(value);
    });
    retry.current = poll.tick;
    return () => {
      live = false;
      retry.current = async () => {};
      poll.stop();
    };
  }, [key]);
  return () => retry.current();
}
