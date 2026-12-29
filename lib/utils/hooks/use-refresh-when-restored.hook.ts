"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** The server reads this tab has shown. */
const shown = new WeakSet<object>();

/**
 * The browser's Back shows a page as Next.js cached it, without reading it again, so it can miss what
 * was just edited. A read that shows a second time is such a page: this asks the server again.
 * `read` is an object the server sent; a new read is a new object, so this cannot loop.
 */
export function useRefreshWhenRestored(read: object): void {
  const router = useRouter();
  // Strict mode runs an effect twice on one instance; a restored page is a new instance.
  const handled = useRef<object | null>(null);
  useEffect(() => {
    if (handled.current === read) return;
    handled.current = read;
    if (shown.has(read)) router.refresh();
    else shown.add(read);
  }, [read, router]);
}
