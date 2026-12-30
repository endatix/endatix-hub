"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/** Server reads that were already on screen once. */
const shown = new WeakSet<object>();

type Read = { read: object; isDue: boolean };

/**
 * Runs `run` once `pending` has settled and the browser is online, at once when both are so. A refresh
 * without a connection loads the whole page. The returned call gives it up.
 */
function whenReadable(
  pending: Promise<unknown> | undefined,
  run: () => void,
): () => void {
  const gone = new AbortController();
  const { signal } = gone;
  const go = () => {
    if (signal.aborted) return;
    if (navigator.onLine) run();
    else window.addEventListener("online", go, { once: true, signal });
  };
  if (pending) void pending.then(go, go);
  else go();
  return () => gone.abort();
}

/** The read on screen, due again when it was on screen before. */
function showingOf(last: { current: Read | null }, read: object): Read {
  if (last.current?.read !== read) {
    last.current = { read, isDue: shown.has(read) };
    shown.add(read);
  }
  return last.current;
}

/**
 * Reads the page from the server again when it comes back from the browser's Back or Forward.
 * Next shows the cached copy then, without the changes made since. `read` is any object from
 * that server read: a new read makes a new object, a restored page reuses the one it had.
 *
 * `writes` says which changes are still on their way, and the page is read again after them.
 * It must not be read before: the read drops Next's cached pages, so Forward has to fetch the
 * page that was left, and a write sent meanwhile holds that navigation until it is answered.
 * While the browser is offline the page is not read; it is once the connection is back.
 */
export function useRefreshWhenRestored(
  read: object,
  writes?: () => Promise<unknown> | undefined,
): void {
  const router = useRouter();
  const last = useRef<Read>(null);

  useEffect(() => {
    const showing = showingOf(last, read);
    if (!showing.isDue) return;

    // Asked here, not while rendering: the page that was left has not handed over its writes then.
    return whenReadable(writes?.(), () => {
      showing.isDue = false;
      router.refresh();
    });
  }, [read, writes, router]);
}
