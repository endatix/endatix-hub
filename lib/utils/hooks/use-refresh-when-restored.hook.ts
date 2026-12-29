"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/** Server reads that were already on screen once. */
const shown = new WeakSet<object>();

type Read = { read: object; isDue: boolean };

/** Runs `run` once `pending` settles, at once without one. The returned call gives that up. */
function afterSettled(
  pending: Promise<unknown> | undefined,
  run: () => void,
): () => void {
  let isGone = false;
  const go = () => {
    if (!isGone) run();
  };
  if (pending) void pending.then(go, go);
  else go();
  return () => {
    isGone = true;
  };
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
 * A write that is only sent later, such as a retry, is not waited for.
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
    return afterSettled(writes?.(), () => {
      showing.isDue = false;
      router.refresh();
    });
  }, [read, writes, router]);
}
