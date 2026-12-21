"use client";

import { useSyncExternalStore } from "react";

const noSubscription = () => () => {};

function format(value: string, timeZone?: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "long",
    timeZone,
  }).format(new Date(value));
}

/**
 * The date a Terms version takes effect, in the browser's time zone. The server
 * renders it in UTC, and hydration swaps in the local date.
 */
export function EffectiveDate({ value }: Readonly<{ value: string }>) {
  const text = useSyncExternalStore(
    noSubscription,
    () => format(value),
    () => format(value, "UTC"),
  );
  return <time dateTime={value}>{text}</time>;
}
