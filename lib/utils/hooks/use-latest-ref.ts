"use client";

import { useEffect, useRef } from "react";

/** A ref that holds the latest value, for callbacks that must not re-run an effect. */
export function useLatestRef<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  }, [value]);
  return ref;
}
