import { createStore, del, get, keys, set } from "idb-keyval";
import type { DraftQueue } from "./draft-queue";
import { SecureConnectionRequiredError } from "@endatix/survey-journal/hash";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";

const store = createStore("form-editor-drafts", "queues");

export function keepLegacyEdit(
  scope: string,
  sessionId: string,
  jsonData: string,
) {
  return set(
    `draft:${scope}:${sessionId}`,
    { legacyDocument: jsonData },
    store,
  );
}

// A queue stored before seqs were tracked continues after the highest seq it holds.
function withLastSeq(queue: DraftQueue): DraftQueue {
  if (queue.lastSeq !== undefined) return queue;
  const seqs = queue.edits.flatMap((edit) =>
    edit.records.map((record) => Number(record.seq)),
  );
  return { ...queue, lastSeq: Math.max(0, ...seqs) };
}

async function readQueue(key: string, head: FormDraft) {
  const saved = await get<DraftQueue | { legacyDocument: string }>(key, store);
  if (!saved) return undefined;
  if (!("legacyDocument" in saved)) return withLastSeq(saved);
  // A pre-cutover edit has no draft version. Only an explicit restore may replace the new draft.
  const edits = [{ saveNo: 1, jsonData: saved.legacyDocument, records: [] }];
  return { base: head, recovery: true, next: 2, sealed: 1, lastSeq: 0, edits };
}

/** Each active editor owns a separate queue, including tabs opened by duplicating a tab. */
async function claim(key: string) {
  let release!: () => void;
  const held = new Promise<void>((done) => {
    release = done;
  });
  return new Promise<(() => void) | undefined>((resolve, reject) => {
    void navigator.locks
      .request(key, { ifAvailable: true }, (lock) => {
        resolve(lock ? release : undefined);
        return lock ? held : undefined;
      })
      .catch(reject);
  });
}

async function availableQueue(prefix: string, signal: AbortSignal) {
  const candidates = (await keys<string>(store)).filter((key) =>
    key.startsWith(prefix),
  );
  const fresh = prefix + crypto.randomUUID();
  for (const key of [...candidates, fresh]) {
    // A discarded React mount must never take the recoverable queue from its replacement.
    signal.throwIfAborted();
    const release = await claim(key);
    if (!release) continue;
    // A tab that emptied its queue and let go after `keys()` ran used this session id: never reuse it.
    if (key === fresh || (await get(key, store))) {
      return { key, release, sessionId: key.slice(prefix.length) };
    }
    release();
  }
  throw new Error("Could not open the local draft.");
}

// Web Locks and randomUUID exist only in a secure context, like the hash a journal save needs.
function assertSecureContext() {
  if (!globalThis.navigator?.locks || !globalThis.crypto?.randomUUID)
    throw new SecureConnectionRequiredError();
}

/** An empty queue is deleted, so a later tab cannot mistake its key for interrupted work. */
function persistTo(key: string) {
  return (state: DraftQueue) =>
    state.edits.length || state.rawText !== undefined
      ? set(key, state, store)
      : del(key, store);
}

export async function openDraftStore(
  scope: string,
  head: FormDraft,
  signal: AbortSignal,
) {
  assertSecureContext();
  const lease = await availableQueue(`draft:${scope}:`, signal);
  try {
    signal.throwIfAborted();
    const queue = await readQueue(lease.key, head);
    signal.throwIfAborted();
    return { ...lease, queue, persist: persistTo(lease.key) };
  } catch (error) {
    lease.release();
    throw error;
  }
}
