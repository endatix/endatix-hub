import { beforeEach, expect, it, vi } from "vitest";
import { keepLegacyEdit, openDraftStore } from "../idb-draft-store";
import { SecureConnectionRequiredError } from "@endatix/survey-journal/hash";
import { DraftAutosave } from "../controller";

const data = vi.hoisted(() => new Map<string, unknown>());
/** Keys `keys()` still lists after their tab deleted them. */
const listed = vi.hoisted(() => new Set<string>());
const reading = vi.hoisted(() => ({ hook: () => {} }));
vi.mock("idb-keyval", () => ({
  createStore: () => ({}),
  set: async (key: string, value: unknown) =>
    data.set(key, structuredClone(value)),
  del: async (key: string) => data.delete(key),
  keys: async () => [...data.keys(), ...listed],
  get: async (key: string) => {
    reading.hook();
    return structuredClone(data.get(key));
  },
}));
const head = {
  version: "7",
  recordsSinceSnapshot: 0,
  contentHash: "head",
  jsonData: "{}",
  hasUnpublishedChanges: false,
};
const scope = JSON.stringify(["tenant", "user", "form"]);
const open = (key = scope) =>
  openDraftStore(key, head, new AbortController().signal);

const lockFree = (key: string) =>
  navigator.locks.request(key, { ifAvailable: true }, async (lock) => !!lock);

beforeEach(() => {
  data.clear();
  listed.clear();
  reading.hook = () => {};
  const held = new Set<string>();
  vi.stubGlobal("navigator", {
    locks: {
      async request(
        key: string,
        _: unknown,
        callback: (lock: object | null) => Promise<unknown>,
      ) {
        if (held.has(key)) return callback(null);
        held.add(key);
        try {
          return await callback({});
        } finally {
          held.delete(key);
        }
      },
    },
  });
});

it("restores a stale legacy save only for its own identity and leaves a concurrent tab's queue alone", async () => {
  await keepLegacyEdit(scope, "legacy-tab", '{"title":"Unsynced"}');
  const other = await open(JSON.stringify(["tenant", "another user", "form"]));
  expect(other.queue).toBeUndefined();
  const first = await open();
  expect(first.sessionId).toBe("legacy-tab");
  expect(first.queue).toMatchObject({
    base: head,
    recovery: true,
    edits: [{ jsonData: '{"title":"Unsynced"}' }],
  });
  const second = await open();
  expect(second.sessionId).not.toBe(first.sessionId);
  expect(second.queue).toBeUndefined();
  await first.persist(first.queue!);
  first.release();
  const reopened = await open();
  expect(reopened.queue).toEqual(first.queue);
  await reopened.persist(DraftAutosave.empty(head));
  expect(data.size).toBe(0);
  other.release();
  second.release();
  reopened.release();
});

it("never claims or discards interrupted work for a cancelled mount", async () => {
  await keepLegacyEdit(scope, "old", '{"title":"Interrupted"}');
  await expect(
    openDraftStore(scope, head, AbortSignal.abort()),
  ).rejects.toThrow();
  const active = await open();
  expect(active.sessionId).toBe("old");
  active.release();
});

it.each([
  ["Web Locks", () => vi.stubGlobal("navigator", {})],
  ["randomUUID", () => vi.stubGlobal("crypto", {})],
])(
  "refuses to open without %s, with the message the save shows",
  async (_, insecure) => {
    insecure();
    await expect(open()).rejects.toBeInstanceOf(SecureConnectionRequiredError);
    await expect(open()).rejects.toThrow(
      "Saving drafts needs a secure connection (HTTPS or localhost).",
    );
    vi.unstubAllGlobals();
  },
);

it("continues after the highest stored seq for a queue saved before seqs were tracked", async () => {
  const edits = [
    { saveNo: 1, jsonData: "{}", records: [{ seq: 3 }, { seq: 5 }] },
  ];
  data.set(`draft:${scope}:older`, { base: head, edits, next: 2, sealed: 0 });
  const opened = await open();
  expect(opened.queue?.lastSeq).toBe(5);
  opened.release();
});

it("does not reuse the session id of a tab that emptied its queue after the keys were listed", async () => {
  const used = `draft:${scope}:used`;
  listed.add(used);
  const opened = await open();
  expect(opened.sessionId).not.toBe("used");
  expect(opened.queue).toBeUndefined();
  expect(await lockFree(used)).toBe(true);
  opened.release();
});

it("lets go of the queue when the mount is cancelled while the queue is read", async () => {
  data.set(`draft:${scope}:tab`, DraftAutosave.empty(head));
  const cancelled = new AbortController();
  reading.hook = () => cancelled.abort();
  await expect(openDraftStore(scope, head, cancelled.signal)).rejects.toThrow();
  reading.hook = () => {};
  const active = await open();
  expect(active.sessionId).toBe("tab");
  active.release();
});
