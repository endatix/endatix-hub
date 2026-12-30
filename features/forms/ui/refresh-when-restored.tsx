"use client";

import { useRefreshWhenRestored } from "@/lib/utils/hooks";
import { leavingSaves } from "../leaving-saves";

/**
 * For a page that shows forms, `read` being what it was given by the server: reads it again when
 * the page is restored, once the designer that was just left has saved.
 */
export function useRefreshFormsWhenRestored(read: object) {
  useRefreshWhenRestored(read, leavingSaves);
}

/** The same for a server-rendered page. */
export function RefreshWhenRestored({ read }: Readonly<{ read: object }>) {
  useRefreshFormsWhenRestored(read);
  return null;
}
