import { createStore, promisifyRequest } from "idb-keyval";
import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import { inTime } from "@/lib/utils/in-time";
import { sameSurvey } from "./same-survey";

/** Raise it when an older Hub could not restore the copy. */
const FORMAT = 1;
const KEPT_FOR_MS = 30 * 24 * 60 * 60_000;
/** A browser whose storage hangs must not hold back a save or a sign-out. */
const STORED_WITHIN_MS = 5_000;
/** Shorter, so that the designer still gets the copy it opens with. */
const LISTED_WITHIN_MS = 2_000;

/** The edits of one designer tab that the server may lack. */
export type DraftCopy = {
  survey: string;
  /** The draft they were made on. */
  base: DraftObservation & { contentHash: string };
  /** Fingerprint of the survey sent last, while its answer is out: finding it saved is the author's own save. */
  sentHash?: string;
};

/** Every open designer tab has one, so that signing out can take it away. The survey is stored beside it. */
type TabEntry = {
  format: number;
  formName: string;
  /** When the survey was last edited; absent while the tab has nothing unsaved. The same in every format. */
  editedAt?: number;
  base?: DraftCopy["base"];
  sentHash?: string;
};

type Tab = { scope: string; id: string };
type StoredTab = Tab & { entry: TabEntry };
type Kind = "tab" | "survey";
type StoredKey = [Kind, scope: string, id: string];
/** When a person last signed out in this browser. A page from before that may not store for them again. */
type SignedOutKey = ["signedOut", userId: string];

/** By the clock that times a sign-out: `performance.timeOrigin` may drift from it. */
const PAGE_LOADED_AT = Date.now() - performance.now();

const stored = createStore("form-draft-copies", "copies");

const keyOf = (kind: Kind, { scope, id }: Tab): StoredKey => [kind, scope, id];
/** The guard against a restore that crashes the tab: written before it, and gone once it went well. */
const triedKey = ({ id }: Tab) => `form-draft-restoring:${id}`;
/** The mark of a copy that the author wants tried once more. */
const AGAIN = "again";

/** A `scope` is `editorScope`'s tenant, user and form. */
function partsOf(scope: string) {
  const [, userId, formId] = JSON.parse(scope) as string[];
  return { userId, formId };
}

function openTabs(store: IDBObjectStore) {
  return promisifyRequest(store.getAllKeys()).then((keys) =>
    (keys as unknown as StoredKey[])
      .filter(([kind]) => kind === "tab")
      .map(([, scope, id]) => ({ scope, id })),
  );
}

function readTabs(isWanted: (tab: Tab) => boolean): Promise<StoredTab[]> {
  return stored("readonly", async (store) => {
    const tabs = (await openTabs(store)).filter((tab) => isWanted(tab));
    return Promise.all(
      tabs.map(async (tab) => ({
        ...tab,
        entry: await promisifyRequest<TabEntry>(store.get(keyOf("tab", tab))),
      })),
    );
  });
}

function removeFrom(store: IDBObjectStore, tab: Tab) {
  store.delete(keyOf("tab", tab));
  store.delete(keyOf("survey", tab));
  forgetTry(tab);
}

const remove = (tab: Tab) =>
  stored("readwrite", (store) => {
    removeFrom(store, tab);
    return promisifyRequest(store.transaction);
  });

/**
 * Writes for an open tab, in one step with the check that nobody signed out: no copy may come back
 * after that. `false` when somebody did.
 */
const change = (tab: Tab, write: (store: IDBObjectStore) => void) =>
  stored("readwrite", async (store) => {
    const isOpen = await promisifyRequest(store.getKey(keyOf("tab", tab)));
    if (!isOpen) return false;
    write(store);
    await promisifyRequest(store.transaction);
    return true;
  });

async function within<T>(work: Promise<T>): Promise<T> {
  const done = await inTime(
    work.then((result) => ({ result })),
    STORED_WITHIN_MS,
    undefined,
  );
  if (!done) throw new Error("The browser's storage did not answer in time.");
  return done.result;
}

function markTry(tab: Tab) {
  try {
    localStorage.setItem(triedKey(tab), "");
  } catch {
    // Full storage: the edits still come back, without the guard.
  }
}
const markOf = (tab: Tab) => localStorage.getItem(triedKey(tab));
const wasTried = (tab: Tab) => ![null, AGAIN].includes(markOf(tab));
const isAskedFor = (tab: Tab) => markOf(tab) === AGAIN;
function forgetTry(tab: Tab) {
  try {
    localStorage.removeItem(triedKey(tab));
  } catch {
    // Blocked storage has no mark either, and must not keep the lock.
  }
}

const lockName = (tab: Tab) => JSON.stringify(keyOf("tab", tab));

/** Holds the tab's copy until it is released, or the page is gone; `undefined` while another page holds it. */
function claim(tab: Tab) {
  return new Promise<(() => Promise<void>) | undefined>((resolve, reject) => {
    const hold = (letGo: () => void) =>
      resolve(() => {
        letGo();
        return ended;
      });
    const ended: Promise<void> = navigator.locks
      .request(lockName(tab), { ifAvailable: true }, (lock) =>
        lock ? new Promise<void>(hold) : resolve(undefined),
      )
      .then(() => {});
    ended.catch(reject);
  });
}

/** Lets go of a lock when what was to be done with it fails; otherwise the caller goes on holding it. */
async function orRelease<T>(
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

type Claimed = {
  tab: Tab;
  release: () => Promise<void>;
  found?: DraftCopy & { editedAt: number };
};

async function readCopy(tab: Tab): Promise<Claimed["found"]> {
  const [entry, survey] = await stored("readonly", (store) =>
    Promise.all([
      promisifyRequest<TabEntry | undefined>(store.get(keyOf("tab", tab))),
      promisifyRequest<string | undefined>(store.get(keyOf("survey", tab))),
    ]),
  );
  if (!entry?.base || !entry.editedAt || survey === undefined) return undefined;
  const { base, sentHash, editedAt } = entry;
  return { survey, base, sentHash, editedAt };
}

const askedForFirst = (a: StoredTab, b: StoredTab) =>
  Number(isAskedFor(b)) - Number(isAskedFor(a)) ||
  b.entry.editedAt! - a.entry.editedAt!;

/** The copies a designer restores by itself, in the order it takes them. A newer Hub's copy and one that crashed the designer stay where they are. */
const restorable = (tabs: StoredTab[]) =>
  tabs
    .filter(({ entry }) => entry.format === FORMAT && entry.editedAt)
    .filter((tab) => !wasTried(tab))
    .sort(askedForFirst);

/** The newest copy of this form that a closed tab left, one the author asks for first. */
async function claimLeft(scope: string): Promise<Claimed | undefined> {
  const tabs = await readTabs((tab) => tab.scope === scope);
  for (const { id } of restorable(tabs)) {
    const tab = { scope, id };
    const release = await claim(tab);
    if (!release) continue;
    // Its tab may have saved everything, or someone signed out, since the list was read.
    const found = await orRelease(release, () => readCopy(tab));
    if (found) return { tab, release, found };
    await release();
  }
  return undefined;
}

/** A copy that no designer restores by itself: showing it crashed one, or a newer Hub wrote it. */
export type SetAsideCopy = {
  id: string;
  reason: "crashed" | "newer";
  editedAt: number;
};

const isOver = ({ editedAt = 0 }: TabEntry) =>
  Date.now() - editedAt > KEPT_FOR_MS;

function setAsideReason({ entry, ...tab }: StoredTab) {
  if (!entry.editedAt || isOver(entry)) return undefined;
  if (entry.format > FORMAT) return "newer";
  return wasTried(tab) ? "crashed" : undefined;
}

/** The copies of this form that are set aside and that no open tab holds, newest first. */
async function setAsideCopies(scope: string): Promise<SetAsideCopy[]> {
  const copies: SetAsideCopy[] = [];
  for (const one of await readTabs((tab) => tab.scope === scope)) {
    const reason = setAsideReason(one);
    if (!reason) continue;
    const release = await claim(one);
    if (!release) continue;
    await release();
    copies.push({ id: one.id, reason, editedAt: one.entry.editedAt! });
  }
  return copies.sort((a, b) => b.editedAt - a.editedAt);
}

async function findKeptEdits(scope: string, savedSurvey: string) {
  const tabs = await readTabs((tab) => tab.scope === scope);
  // Asked, not claimed: a lock taken here would hide the copy from the designer.
  const { held = [] } = await navigator.locks.query();
  const open = new Set(held.map(({ name }) => name));
  const left = tabs.filter((tab) => !open.has(lockName(tab)));
  if (left.some((tab) => setAsideReason(tab))) return true;
  const [next] = restorable(left);
  const copy = next && (await readCopy(next));
  return !!copy && !sameSurvey(copy.survey, savedSurvey);
}

/** Whether a designer opened now would give the author edits that `savedSurvey` lacks, or offer a set-aside copy. */
export function hasKeptEdits(
  scope: string,
  savedSurvey: string,
): Promise<boolean> {
  // No time limit: nothing waits for this, and giving up would leave the edits unmentioned.
  return findKeptEdits(scope, savedSurvey).catch(() => false);
}

/** Whether a copy that crashed a designer is still here, and no open tab holds it. */
export async function isSetAside(scope: string, id: string): Promise<boolean> {
  const release = await claim({ scope, id });
  if (!release) return false;
  try {
    const [one] = await within(readTabs((tab) => tab.id === id));
    return !!one && setAsideReason(one) === "crashed";
  } finally {
    await release();
  }
}

/** The survey of a copy that was set aside; `undefined` once it is gone. */
export async function readSetAsideCopy(
  scope: string,
  id: string,
): Promise<string | undefined> {
  const survey = await within(
    stored("readonly", (store) =>
      promisifyRequest<unknown>(store.get(keyOf("survey", { scope, id }))),
    ),
  );
  // A newer Hub may store it in another shape.
  return survey === undefined || typeof survey === "string"
    ? survey
    : JSON.stringify(survey);
}

/** Has the next designer restore a copy that crashed one. */
export function retryCopy(scope: string, id: string): void {
  const tab = { scope, id };
  try {
    localStorage.setItem(triedKey(tab), AGAIN);
  } catch {
    // Full storage: the copy stays set aside, which is safer than without its mark.
  }
}

/** Whether the page was loaded before this person signed out: the browser's Back can show it again. */
async function isSignedOut(store: IDBObjectStore, scope: string) {
  const key: SignedOutKey = ["signedOut", partsOf(scope).userId];
  const at = await promisifyRequest<number | undefined>(store.get(key));
  return at !== undefined && at >= PAGE_LOADED_AT;
}

async function claimNew(scope: string, formName: string): Promise<Claimed> {
  const tab = { scope, id: crypto.randomUUID() };
  const release = (await claim(tab))!;
  const entry: TabEntry = { format: FORMAT, formName };
  await orRelease(release, () =>
    stored("readwrite", async (store) => {
      if (await isSignedOut(store, scope))
        throw new Error("This page may not keep a copy after signing out.");
      store.put(entry, keyOf("tab", tab));
      await promisifyRequest(store.transaction);
    }),
  );
  return { tab, release };
}

/** Removes what no open tab holds any more: old copies, and the entries of closed tabs without one. */
async function tidy() {
  for (const { entry, ...tab } of await readTabs(() => true)) {
    if (!isOver(entry)) continue;
    const release = await claim(tab);
    if (!release) continue;
    try {
      const [now] = await readTabs(({ id }) => id === tab.id);
      if (now && isOver(now.entry)) await remove(tab);
    } finally {
      await release();
    }
  }
}

/** What one open designer keeps on this device. */
export type TabCopy = {
  /** What an earlier tab left unsaved. */
  found?: DraftCopy & { editedAt: number };
  /** What earlier tabs left and only a person can bring back. */
  setAside: SetAsideCopy[];
  /** Rejects when this device does not keep it. */
  keep(copy: DraftCopy): Promise<void>;
  /** The server has everything. */
  clear(): Promise<void>;
  /** What was found is on screen, and the browser survived it. */
  survived(): void;
  /** Lets another tab have the copy, if there is one; after a crash none tries it again. */
  release(options?: { hasCrashed: boolean }): Promise<void>;
};

function tabCopy(
  { tab, release, found }: Claimed,
  formName: string,
  setAside: SetAsideCopy[],
): TabCopy {
  const empty: TabEntry = { format: FORMAT, formName };
  /** What is surely stored. A write that failed, or took too long, may still have arrived. */
  let last = found && { survey: found.survey, editedAt: found.editedAt };
  let mayHoldCopy = !!found;
  const stopWatching = () =>
    globalThis.removeEventListener("pagehide", survived);
  const survived = () => {
    forgetTry(tab);
    stopWatching();
  };
  // One that crashed before stays marked until it is on screen, however its designer is left.
  const isRetry = !!found && isAskedFor(tab);
  if (found) {
    markTry(tab);
    // Leaving is not a crash.
    if (!isRetry) globalThis.addEventListener("pagehide", survived);
  }
  const clear = async () => {
    if (!mayHoldCopy) return;
    last = undefined;
    const write = change(tab, (store) => {
      store.put(empty, keyOf("tab", tab));
      store.delete(keyOf("survey", tab));
    });
    await within(write);
    mayHoldCopy = false;
  };
  return {
    found,
    setAside,
    survived,
    async keep({ survey, ...rest }) {
      const isStored = last?.survey === survey;
      const editedAt = isStored ? last!.editedAt : Date.now();
      last = undefined;
      mayHoldCopy = true;
      const write = change(tab, (store) => {
        store.put({ ...empty, ...rest, editedAt }, keyOf("tab", tab));
        if (!isStored) store.put(survey, keyOf("survey", tab));
      });
      if (!(await within(write)))
        throw new Error("This tab may not keep a copy any more.");
      last = { survey, editedAt };
    },
    clear,
    async release(options) {
      if (options?.hasCrashed || isRetry) stopWatching();
      else survived();
      if (!mayHoldCopy) await within(remove(tab)).catch(() => {});
      await release();
    },
  };
}

/** `false` in a browser without the storage, or without the locks that keep two tabs apart. */
export function canKeepCopies() {
  try {
    return !!globalThis.indexedDB && !!globalThis.navigator?.locks;
  } catch {
    // Reading `indexedDB` throws where the browser blocks all storage.
    return false;
  }
}

/** Opens this designer's place on the device, with the newest copy that a closed tab left. */
export async function openTabCopy(
  scope: string,
  formName: string,
): Promise<TabCopy> {
  const claimed = (await claimLeft(scope)) ?? (await claimNew(scope, formName));
  // Before this one is marked as tried. The form opens also when the others cannot be listed.
  const listed = setAsideCopies(scope).catch(() => []);
  const setAside = await inTime(listed, LISTED_WITHIN_MS, []);
  void tidy().catch(() => {});
  return tabCopy(claimed, formName, setAside);
}

const belongsTo = (userIds: string[]) => (tab: Tab) =>
  userIds.includes(partsOf(tab.scope).userId);

export type UnsavedForm = { formId: string; name: string };

/** The forms with edits on this device that the server may lack, in every organization of the person. */
export async function unsavedFormsOf(
  userIds: string[],
): Promise<UnsavedForm[]> {
  const tabs = await readTabs(belongsTo(userIds));
  const forms = tabs
    .filter(({ entry }) => entry.editedAt)
    .map(({ scope, entry }): [string, string] => [
      partsOf(scope).formId,
      entry.formName,
    ]);
  return Array.from(new Map(forms), ([formId, name]) => ({ formId, name }));
}

/** Deletes a person's copies. Their open designers keep none from now on. */
export async function deleteCopiesOf(userIds: string[]): Promise<void> {
  const isTheirs = belongsTo(userIds);
  const write = stored("readwrite", async (store) => {
    for (const tab of (await openTabs(store)).filter((one) => isTheirs(one)))
      removeFrom(store, tab);
    for (const userId of userIds)
      store.put(Date.now(), ["signedOut", userId] satisfies SignedOutKey);
    await promisifyRequest(store.transaction);
  });
  await within(write);
}

/** Deletes what closed tabs left of a form whose changes were discarded. */
export async function deleteLeftCopies(scope: string): Promise<void> {
  for (const tab of await readTabs((one) => one.scope === scope)) {
    const release = await claim(tab);
    if (!release) continue;
    await remove(tab).finally(release);
  }
}
