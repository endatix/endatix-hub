// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { clear, createStore, getMany, keys, set, update } from "idb-keyval";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "fake-indexeddb/auto";
import { stubWebLocks } from "@/test/stubs/web-locks";
import {
  deleteCopiesOf,
  deleteLeftCopies,
  isSetAside,
  openTabCopy,
  readSetAsideCopy,
  retryCopy,
  unsavedFormsOf,
  type TabCopy,
} from "../draft-copies";

const DAY_MS = 24 * 60 * 60_000;
const device = createStore("form-draft-copies", "copies");
const scopeOf = (user: string, form = "42", tenant = "1") =>
  JSON.stringify([tenant, user, form]);
const mine = scopeOf("ann");
const base = { version: "7", contentHash: "seven" };
const copyOf = (title: string) => ({ survey: JSON.stringify({ title }), base });
/** What is stored, beside the time of a sign-out. */
const copies = async () =>
  (await keys<[kind: string]>(device)).filter(([kind]) => kind !== "signedOut");
const titleOf = (tab: TabCopy) =>
  tab.found && JSON.parse(tab.found.survey).title;

let page: ReturnType<typeof stubWebLocks>;
beforeEach(async () => {
  page = stubWebLocks();
  vi.stubGlobal("crypto", webcrypto);
  localStorage.clear();
  await clear(device);
});

/** A designer that kept an edit and then crashed. */
async function crashWith(title: string, scope = mine, name = "Survey") {
  const tab = await openTabCopy(scope, name);
  // Its tidying up ends while the tab still lives.
  await new Promise((resolve) => setTimeout(resolve, 20));
  await tab.keep(copyOf(title));
  page.closePage();
}

describe("a copy left by a crash", () => {
  it("comes back for its own person and form only, with the time of the edit", async () => {
    // Arrange
    vi.useFakeTimers({
      now: Date.parse("2026-12-28T14:32:00Z"),
      toFake: ["Date"],
    });
    await crashWith("Mine");
    vi.setSystemTime(Date.parse("2026-12-28T15:00:00Z"));

    // Act
    const other = await openTabCopy(scopeOf("bob"), "Survey");
    const otherForm = await openTabCopy(scopeOf("ann", "43"), "Survey");
    const own = await openTabCopy(mine, "Survey");
    vi.useRealTimers();

    // Assert
    expect(other.found).toBeUndefined();
    expect(otherForm.found).toBeUndefined();
    expect(own.found).toEqual({
      ...copyOf("Mine"),
      sentHash: undefined,
      editedAt: Date.parse("2026-12-28T14:32:00Z"),
    });
  });

  it("keeps the time of the edit when the same survey is stored again for another send", async () => {
    // Arrange
    const now = Date.now();
    vi.useFakeTimers({ now, toFake: ["Date"] });
    const tab = await openTabCopy(mine, "Survey");
    await tab.keep(copyOf("Mine"));
    vi.setSystemTime(now + 9_000);

    // Act
    await tab.keep({ ...copyOf("Mine"), sentHash: "sent" });
    vi.useRealTimers();
    page.closePage();

    // Assert
    const { found } = await openTabCopy(mine, "Survey");
    expect(found).toMatchObject({ editedAt: now, sentHash: "sent" });
  });

  it("of two tabs comes back newest first, and the other one at the next opening", async () => {
    // Arrange
    const now = Date.now();
    vi.useFakeTimers({ now: now - 2_000, toFake: ["Date"] });
    const first = await openTabCopy(mine, "Survey");
    const second = await openTabCopy(mine, "Survey");
    await first.keep(copyOf("Older"));
    vi.setSystemTime(now - 1_000);
    await second.keep(copyOf("Newer"));
    vi.useRealTimers();
    page.closePage();

    // Act
    const reopened = await openTabCopy(mine, "Survey");
    const next = await openTabCopy(mine, "Survey");

    // Assert
    expect([titleOf(reopened), titleOf(next)]).toEqual(["Newer", "Older"]);
  });

  it("is not taken from a tab that is still open", async () => {
    // Arrange
    const open = await openTabCopy(mine, "Survey");
    await open.keep(copyOf("Mine"));

    // Act & Assert
    expect((await openTabCopy(mine, "Survey")).found).toBeUndefined();
  });

  it("is gone once the server has everything", async () => {
    // Arrange
    const tab = await openTabCopy(mine, "Survey");
    await tab.keep(copyOf("Mine"));
    await tab.clear();
    page.closePage();

    // Act & Assert
    expect((await openTabCopy(mine, "Survey")).found).toBeUndefined();
  });

  it("leaves nothing on the device when a designer closes with everything saved", async () => {
    // Arrange
    const tab = await openTabCopy(mine, "Survey");
    await tab.keep(copyOf("Mine"));
    await tab.clear();

    // Act
    await tab.release();

    // Assert
    expect(await keys(device)).toEqual([]);
  });

  it("stays where it is when a newer Hub wrote it", async () => {
    // Arrange
    await crashWith("Mine");
    const [entry] = (await keys(device)).filter(
      (key) => (key as unknown as string[])[0] === "tab",
    );
    await update<object>(entry, (old) => ({ ...old, format: 2 }), device);

    // Act
    const tab = await openTabCopy(mine, "Survey");

    // Assert
    expect(tab.found).toBeUndefined();
    expect(await keys(device)).toContainEqual(entry);
  });
});

describe("a restore that crashes the tab", () => {
  it("is not tried again, and the copy stays", async () => {
    // Arrange
    await crashWith("Mine");
    await openTabCopy(mine, "Survey");
    page.closePage();

    // Act
    const next = await openTabCopy(mine, "Survey");

    // Assert
    expect(next.found).toBeUndefined();
    expect(await unsavedFormsOf(["ann"])).toEqual([
      { formId: "42", name: "Survey" },
    ]);
  });

  it.each([
    ["the restore went well", (tab: TabCopy) => tab.survived()],
    [
      "the author reloads before the form is on screen",
      () => window.dispatchEvent(new Event("pagehide")),
    ],
  ])("is not assumed when %s", async (_, act) => {
    // Arrange
    await crashWith("Mine");
    act(await openTabCopy(mine, "Survey"));
    page.closePage();

    // Act & Assert
    expect(titleOf(await openTabCopy(mine, "Survey"))).toBe("Mine");
  });

  it("does not hold the edits back in a browser that cannot store the guard", async () => {
    // Arrange
    await crashWith("Mine");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });

    // Act & Assert
    expect(titleOf(await openTabCopy(mine, "Survey"))).toBe("Mine");
  });
});

it("lets the next opening have the copy when reading it failed", async () => {
  // Arrange
  await crashWith("Mine");
  // The first read is of the list; the second one is of the copy itself.
  const original = IDBObjectStore.prototype.get;
  let reads = 0;
  vi.spyOn(IDBObjectStore.prototype, "get").mockImplementation(function (
    this: IDBObjectStore,
    key,
  ) {
    if (++reads === 2) throw new DOMException("gone", "UnknownError");
    return original.call(this, key);
  });

  // Act
  const failed = openTabCopy(mine, "Survey");

  // Assert
  await expect(failed).rejects.toThrow("gone");
  expect(titleOf(await openTabCopy(mine, "Survey"))).toBe("Mine");
});

describe("signing out", () => {
  it("names the forms with unsaved edits in every organization, and only of that person", async () => {
    // Arrange
    await crashWith("Mine", mine, "Feedback");
    await crashWith("Mine", scopeOf("ann", "43", "2"), "Intake");
    await crashWith("Theirs", scopeOf("bob", "44"), "Secret");
    await openTabCopy(scopeOf("ann", "45"), "Nothing unsaved");

    // Act
    const forms = await unsavedFormsOf(["ann"]);

    // Assert
    expect(forms.toSorted((a, b) => a.formId.localeCompare(b.formId))).toEqual([
      { formId: "42", name: "Feedback" },
      { formId: "43", name: "Intake" },
    ]);
  });

  it("deletes everything of that person and nothing of another", async () => {
    // Arrange
    await crashWith("Mine");
    await crashWith("Mine", scopeOf("ann", "43", "2"));
    await crashWith("Theirs", scopeOf("bob"));

    // Act
    await deleteCopiesOf(["ann"]);

    // Assert
    expect(JSON.stringify(await copies())).not.toContain("ann");
    expect(titleOf(await openTabCopy(scopeOf("bob"), "Survey"))).toBe("Theirs");
  });

  it("stops a designer that is still open from storing again", async () => {
    // Arrange
    const open = await openTabCopy(mine, "Survey");
    await open.keep(copyOf("Before"));

    // Act
    await deleteCopiesOf(["ann"]);
    const later = open.keep(copyOf("After"));

    // Assert
    await expect(later).rejects.toThrow();
    await open.clear();
    expect(await copies()).toEqual([]);
  });

  it("wins over a write that was already on its way", async () => {
    // Arrange
    const open = await openTabCopy(mine, "Survey");

    // Act
    await Promise.allSettled([
      open.keep(copyOf("One")),
      deleteCopiesOf(["ann"]),
      open.keep(copyOf("Two")),
    ]);

    // Assert
    expect(await copies()).toEqual([]);
  });
});

describe("tidying up", () => {
  it("removes copies older than 30 days, of anyone, and keeps younger ones", async () => {
    // Arrange
    vi.useFakeTimers({ now: 100 * DAY_MS, toFake: ["Date"] });
    await crashWith("Old", scopeOf("bob"));
    vi.setSystemTime(102 * DAY_MS);
    await crashWith("Young", scopeOf("cem"));
    vi.setSystemTime(131 * DAY_MS);

    // Act
    await openTabCopy(mine, "Survey");

    // Assert
    await vi.waitFor(async () =>
      expect(JSON.stringify(await keys(device))).not.toContain("bob"),
    );
    expect(await unsavedFormsOf(["cem"])).toHaveLength(1);
    vi.useRealTimers();
  });

  it("removes a closed tab's entry without a copy, not an open one's", async () => {
    // Arrange
    await openTabCopy(scopeOf("bob"), "Survey");
    page.closePage();
    const open = await openTabCopy(scopeOf("cem"), "Survey");

    // Act
    await openTabCopy(mine, "Survey");

    // Assert
    await vi.waitFor(async () =>
      expect(JSON.stringify(await keys(device))).not.toContain("bob"),
    );
    await open.keep(copyOf("Still kept"));
  });
});

it("deletes what closed tabs left of a discarded form, not an open tab's copy", async () => {
  // Arrange
  await crashWith("Left");
  await crashWith("Other form", scopeOf("ann", "43"));
  const open = await openTabCopy(scopeOf("ann", "44"), "Open");
  await open.keep(copyOf("Open"));

  // Act
  await deleteLeftCopies(mine);
  await deleteLeftCopies(scopeOf("ann", "44"));

  // Assert
  const left = await unsavedFormsOf(["ann"]);
  expect(left.map(({ formId }) => formId).toSorted()).toEqual(["43", "44"]);
});

describe("a write that took too long, and arrived after all", () => {
  /** Runs a write that ends only after the time limit. */
  async function writeLate(tab: TabCopy) {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const kept = expect(tab.keep(copyOf("Late"))).rejects.toThrow("in time");
    vi.advanceTimersByTime(5_000);
    await kept;
    vi.useRealTimers();
    await vi.waitFor(async () =>
      expect(await unsavedFormsOf(["ann"])).toHaveLength(1),
    );
  }

  it("is deleted once the server has everything", async () => {
    // Arrange
    const tab = await openTabCopy(mine, "Survey");
    await writeLate(tab);

    // Act
    await tab.clear();

    // Assert
    expect(await unsavedFormsOf(["ann"])).toEqual([]);
  });

  it("does not pass for the survey that was stored before it", async () => {
    // Arrange
    const tab = await openTabCopy(mine, "Survey");
    await tab.keep(copyOf("First"));
    await writeLate(tab);

    // Act
    await tab.keep(copyOf("First"));
    page.closePage();

    // Assert
    expect(titleOf(await openTabCopy(mine, "Survey"))).toBe("First");
  });
});

it("reports a storage that does not answer as not kept", async () => {
  // Arrange
  const tab = await openTabCopy(mine, "Survey");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.spyOn(IDBObjectStore.prototype, "getKey").mockReturnValue({} as never);

  // Act
  const kept = expect(tab.keep(copyOf("Mine"))).rejects.toThrow("in time");
  await vi.advanceTimersByTimeAsync(5_000);

  // Assert
  await kept;
  vi.useRealTimers();
});

describe("a page from before the sign-out", () => {
  it("may not keep a copy again, also when its designer opens anew", async () => {
    // Arrange
    const tab = await openTabCopy(mine, "Survey");
    await tab.release();
    await deleteCopiesOf(["ann"]);

    // Act
    const opening = openTabCopy(mine, "Survey");

    // Assert
    await expect(opening).rejects.toThrow("signing out");
    expect((await openTabCopy(scopeOf("bob"), "Survey")).found).toBeUndefined();
  });

  it("does not stop a page that was loaded after it", async () => {
    // Arrange
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now - performance.now() - 1);
    await deleteCopiesOf(["ann"]);
    vi.mocked(Date.now).mockReturnValue(now);

    // Act
    const tab = await openTabCopy(mine, "Survey");
    await tab.keep(copyOf("Mine"));

    // Assert
    expect(await unsavedFormsOf(["ann"])).toHaveLength(1);
  });
});

describe("a copy that is set aside", () => {
  /** Restores the newest copy and crashes while showing it. */
  async function crashOnRestore() {
    await openTabCopy(mine, "Survey");
    page.closePage();
  }
  const titleIn = async (id: string) =>
    JSON.parse((await readSetAsideCopy(mine, id))!).title;
  /** Rewrites a stored entry as another Hub would have. */
  async function writtenByNewerHub(format = 2) {
    const [entry] = (
      await keys<[kind: string, scope: string, id: string]>(device)
    ).filter(([kind]) => kind === "tab");
    await update<object>(entry, (old) => ({ ...old, format }), device);
    return entry;
  }

  it("is offered after a restore crashed, and can still be read", async () => {
    // Arrange
    await crashWith("Mine");
    await crashOnRestore();

    // Act
    const tab = await openTabCopy(mine, "Survey");

    // Assert
    expect(tab.found).toBeUndefined();
    expect(tab.setAside).toEqual([
      {
        id: expect.any(String),
        reason: "crashed",
        editedAt: expect.any(Number),
      },
    ]);
    expect(await titleIn(tab.setAside[0].id)).toBe("Mine");
  });

  it("comes back once the author tries again, before a newer copy", async () => {
    // Arrange
    await crashWith("Crashing");
    await crashOnRestore();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await crashWith("Newer");
    const before = await openTabCopy(mine, "Survey");
    const [{ id }] = before.setAside;
    page.closePage();

    // Act
    retryCopy(mine, id);
    const after = await openTabCopy(mine, "Survey");

    // Assert
    expect(titleOf(after)).toBe("Crashing");
  });

  it("is offered again when trying again crashes too", async () => {
    // Arrange
    await crashWith("Mine");
    await crashOnRestore();
    const before = await openTabCopy(mine, "Survey");
    const [{ id }] = before.setAside;
    page.closePage();
    retryCopy(mine, id);
    await crashOnRestore();

    // Act
    const tab = await openTabCopy(mine, "Survey");

    // Assert
    expect(tab.found).toBeUndefined();
    expect(tab.setAside.map((copy) => copy.id)).toEqual([id]);
  });

  it("is offered again, not restored, when a retry is left before it showed", async () => {
    // Arrange
    await crashWith("Mine");
    // A crashed page hears no more events; jsdom's one window would.
    const listen = vi.spyOn(window, "addEventListener").mockReturnValue();
    await crashOnRestore();
    listen.mockRestore();
    const before = await openTabCopy(mine, "Survey");
    const [{ id }] = before.setAside;
    page.closePage();
    retryCopy(mine, id);
    const retried = await openTabCopy(mine, "Survey");

    // Act
    window.dispatchEvent(new Event("pagehide"));
    await retried.release({ hasCrashed: false });
    const next = await openTabCopy(mine, "Survey");

    // Assert
    expect(next.found).toBeUndefined();
    expect(next.setAside.map((copy) => copy.id)).toEqual([id]);
  });

  it("is only there to try again while no tab holds it and it still exists", async () => {
    // Arrange
    await crashWith("Mine");
    await crashOnRestore();
    const tab = await openTabCopy(mine, "Survey");
    const [{ id }] = tab.setAside;

    // Act
    const atFirst = await isSetAside(mine, id);
    retryCopy(mine, id);
    const taken = await openTabCopy(mine, "Survey");
    const whileTaken = await isSetAside(mine, id);
    taken.survived();
    await taken.clear();
    await taken.release();

    // Assert
    expect([atFirst, whileTaken, await isSetAside(mine, id)]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("is offered when a newer Hub wrote it, and left as it is", async () => {
    // Arrange
    await crashWith("Mine");
    const entry = await writtenByNewerHub();
    const [written] = await getMany([entry], device);

    // Act
    const tab = await openTabCopy(mine, "Survey");
    const title = await titleIn(tab.setAside[0].id);

    // Assert
    expect(tab.setAside).toMatchObject([{ reason: "newer" }]);
    expect(title).toBe("Mine");
    expect(await getMany([entry], device)).toEqual([written]);
  });

  it("reads a newer Hub's survey that is not stored as text", async () => {
    // Arrange
    await crashWith("Mine");
    const [, scope, id] = await writtenByNewerHub();
    await set(["survey", scope, id], { title: "Shaped anew" }, device);

    // Act
    const tab = await openTabCopy(mine, "Survey");

    // Assert
    expect(await titleIn(tab.setAside[0].id)).toBe("Shaped anew");
  });

  it("is not offered while another tab is restoring it, or once it is 30 days old", async () => {
    // Arrange
    await crashWith("Mine");
    const restoring = await openTabCopy(mine, "Survey");

    // Act
    const meanwhile = await openTabCopy(mine, "Survey");
    page.closePage();
    vi.useFakeTimers({ now: Date.now() + 31 * DAY_MS, toFake: ["Date"] });
    const later = await openTabCopy(mine, "Survey");
    vi.useRealTimers();

    // Assert
    expect(titleOf(restoring)).toBe("Mine");
    expect(meanwhile.setAside).toEqual([]);
    expect(later.setAside).toEqual([]);
  });

  it("is gone for good after a sign-out", async () => {
    // Arrange
    await crashWith("Mine");
    await crashOnRestore();
    const tab = await openTabCopy(mine, "Survey");

    // Act
    await deleteCopiesOf(["ann"]);

    // Assert
    expect(await readSetAsideCopy(mine, tab.setAside[0].id)).toBeUndefined();
  });
});
