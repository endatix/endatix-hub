"use client";

import { useEffect, useState } from "react";

/**
 * A value the server streams after the control that reads it has rendered. It does not suspend: the
 * control shows `fallback` until the value arrives, then keeps the newest one.
 */
export function useLateValue<T>(
  promise: Promise<T> | undefined,
  fallback: T,
): T {
  const [value, setValue] = useState(fallback);
  useEffect(() => {
    let current = true;
    promise?.then(
      (next) => {
        if (current) setValue(next);
      },
      // The page that passed the promise reports the failed read; the fallback stays.
      () => {},
    );
    return () => {
      current = false;
    };
  }, [promise]);
  return value;
}
