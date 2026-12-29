"use client";

import { useRefreshWhenRestored } from "@/lib/utils/hooks";

/** For a server page: reads it again when the browser's Back brings back the cached one. */
export function RefreshWhenRestored({ read }: Readonly<{ read: object }>) {
  useRefreshWhenRestored(read);
  return null;
}
