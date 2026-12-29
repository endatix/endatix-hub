// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { webcrypto } from "node:crypto";
import { writerHash } from "@endatix/survey-journal/hash";
import { clear, createStore } from "idb-keyval";
import { beforeEach, expect, it, vi } from "vitest";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { openTabCopy } from "@/lib/survey-features/draft-autosave/draft-copies";
import { stubWebLocks } from "@/test/stubs/web-locks";
import { persistTo, withDeviceCopy, type DeviceCopy } from "../device-copy";
import { forgetUnsavedForTests, openAutosave } from "../open-autosave";
import { saveDraftAction } from "../save-draft.action";

vi.mock("../save-draft.action", () => ({ saveDraftAction: vi.fn() }));

const scope = JSON.stringify(["1", "ann", "42"]);
const owner = { formId: "42", scope };
const headAt = (version: string, contentHash: string) =>
  ({
    version,
    contentHash,
    jsonData: '{"title":"Theirs"}',
    recordsSinceSnapshot: 0,
    hasUnpublishedChanges: true,
  }) as FormDraft;
/** The author's last save, and the edit after it. */
const sent = '{"title":"Sent"}';
const mine = '{"title":"Mine"}';

let page: ReturnType<typeof stubWebLocks>;
beforeEach(async () => {
  page = stubWebLocks();
  vi.stubGlobal("crypto", webcrypto);
  localStorage.clear();
  await clear(createStore("form-draft-copies", "copies"));
  forgetUnsavedForTests();
});

/** A tab that sent its edit, and closed before the answer. */
async function sentAndClosed() {
  const tab = await openTabCopy(scope, "Survey");
  // Its tidying up ends while the tab still lives.
  await new Promise((resolve) => setTimeout(resolve, 20));
  await tab.keep({
    survey: mine,
    base: { version: "7", contentHash: "seven" },
    sentHash: await writerHash(sent),
  });
  page.closePage();
}

/** Opens the form as a reload does, and closes the tab before the author does anything. */
async function reload(head: FormDraft) {
  const copy = await new Promise<DeviceCopy | undefined>((resolve) => {
    withDeviceCopy([scope, "Survey", head], resolve);
  });
  const bindings = { change: vi.fn(), load: vi.fn() };
  const autosave = openAutosave(owner, head, bindings, copy);
  // Every write to the device is queued before this one ends.
  await autosave.controller.close();
  // Leaving is not a crash.
  window.dispatchEvent(new Event("pagehide"));
  page.closePage();
  return copy!.left!;
}

it("asks again after a reload while a colleague's discard is not decided", async () => {
  // Arrange: the save arrived and was taken back, two versions on with the old content.
  await sentAndClosed();
  const takenBack = headAt("9", "seven");

  // Act
  const first = await reload(takenBack);
  const second = await reload(takenBack);

  // Assert
  expect(first.isMoved).toBe(true);
  expect(second.isMoved).toBe(true);
  expect(saveDraftAction).not.toHaveBeenCalled();
});

it("keeps the fingerprint across a reload that sends nothing", async () => {
  // Arrange
  await sentAndClosed();

  // Act
  await reload(headAt("7", "seven"));
  const landed = { ...headAt("8", await writerHash(sent)), jsonData: sent };
  const late = await reload(landed);

  // Assert
  expect(late.isMoved).toBe(false);
});

it("forgets what this designer sent once that request is dropped", async () => {
  // Arrange
  const keep = vi.fn(async () => {});
  const persist = persistTo({ keep } as never, {
    base: { version: "7", contentHash: "seven" },
    sentHash: "restored",
  });
  const queue = {
    base: headAt("7", "seven"),
    edits: [{ saveNo: 1, jsonData: mine, records: [] }],
  } as never as Parameters<typeof persist>[0];

  // Act
  await persist(queue);
  await persist({ ...queue, request: { version: "7", jsonData: sent } });
  await persist(queue);

  // Assert
  const stored = keep.mock.calls.map(
    (call) => (call as unknown as [{ sentHash?: string }])[0].sentHash,
  );
  expect(stored).toEqual(["restored", await writerHash(sent), undefined]);
});
