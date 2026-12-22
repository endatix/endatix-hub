"use client";

import { useCallback, useEffect, useRef } from "react";

/** Reads a signal that aborts when the component unmounts. */
export function useUnmountSignal() {
  const lifetime = useRef(new AbortController());
  useEffect(() => {
    // Strict Mode runs effects twice: a second mount needs a signal of its own.
    if (lifetime.current.signal.aborted)
      lifetime.current = new AbortController();
    return () => lifetime.current.abort();
  }, []);
  return useCallback(() => lifetime.current.signal, []);
}
