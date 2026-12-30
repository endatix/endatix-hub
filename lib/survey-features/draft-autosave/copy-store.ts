import { createStore, promisifyRequest } from "idb-keyval";
import { inTime } from "@/lib/utils/in-time";

/** The browser's storage and its locks, shared by the copies of a survey and of its JSON text. */

/** Raise it when an older Hub could not restore the copy. */
export const FORMAT = 1;
const KEPT_FOR_MS = 30 * 24 * 60 * 60_000;
/** A browser whose storage hangs must not hold back a save or a sign-out. */
const STORED_WITHIN_MS = 5_000;

export type Tab = { scope: string; id: string };
/** A `tab` and its `survey`, or a `text` of the JSON tab that was not saved. */
export type Kind = "tab" | "survey" | "text";
export type StoredKey = [Kind, scope: string, id: string];
/** When a person last signed out in this browser. A page from before that may not store for them again. */
export type SignedOutKey = ["signedOut", userId: string];

/** By the clock that times a sign-out: `performance.timeOrigin` may drift from it. */
const PAGE_LOADED_AT = Date.now() - performance.now();

export const stored = createStore("form-draft-copies", "copies");

export const keyOf = (kind: Kind, { scope, id }: Tab): StoredKey => [
  kind,
  scope,
  id,
];

export const isExpired = (at: number) => Date.now() - at > KEPT_FOR_MS;

/** A `scope` is `editorScope`'s tenant, user and form. */
export function partsOf(scope: string) {
  const [, userId, formId] = JSON.parse(scope) as string[];
  return { userId, formId };
}

export const lockName = (tab: Tab, kind: Kind = "tab") =>
  JSON.stringify(keyOf(kind, tab));

/** Holds a copy until it is released, or the page is gone; `undefined` while another page holds it. */
export function claim(tab: Tab, kind: Kind = "tab") {
  return new Promise<(() => Promise<void>) | undefined>((resolve, reject) => {
    const hold = (letGo: () => void) =>
      resolve(() => {
        letGo();
        return ended;
      });
    const ended: Promise<void> = navigator.locks
      .request(lockName(tab, kind), { ifAvailable: true }, (lock) =>
        lock ? new Promise<void>(hold) : resolve(undefined),
      )
      .then(() => {});
    ended.catch(reject);
  });
}

/** Lets go of a lock when what was to be done with it fails; otherwise the caller goes on holding it. */
export async function orRelease<T>(
  release: () => Promise<void>,
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    await release().catch(() => {});
    throw error;
  }
}

/**
 * Writes for an open tab, in one step with the check that nobody signed out: no copy may come back
 * after that. `false` when somebody did.
 */
export const change = (tab: Tab, write: (store: IDBObjectStore) => void) =>
  stored("readwrite", async (store) => {
    const isOpen = await promisifyRequest(store.getKey(keyOf("tab", tab)));
    if (!isOpen) return false;
    write(store);
    await promisifyRequest(store.transaction);
    return true;
  });

export async function within<T>(work: Promise<T>): Promise<T> {
  const done = await inTime(
    work.then((result) => ({ result })),
    STORED_WITHIN_MS,
    undefined,
  );
  if (!done) throw new Error("The browser's storage did not answer in time.");
  return done.result;
}

/** Whether the page was loaded before this person signed out: the browser's Back can show it again. */
export async function isSignedOut(store: IDBObjectStore, scope: string) {
  const key: SignedOutKey = ["signedOut", partsOf(scope).userId];
  const at = await promisifyRequest<number | undefined>(store.get(key));
  return at !== undefined && at >= PAGE_LOADED_AT;
}
