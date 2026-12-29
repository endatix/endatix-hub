// @vitest-environment jsdom
import { getMany, keys, set, update } from "idb-keyval";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteCopiesOf,
  isSetAside,
  openTabCopy,
  readSetAsideCopy,
  retryCopy,
} from "../draft-copies";
import {
  DAY_MS,
  crashWith,
  device,
  freshDevice,
  mine,
  page,
  titleOf,
} from "./copies";

beforeEach(freshDevice);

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

  it("stays set aside when the browser cannot store that it is to be tried", async () => {
    // Arrange
    await crashWith("Mine");
    await crashOnRestore();
    const before = await openTabCopy(mine, "Survey");
    const [{ id }] = before.setAside;
    page.closePage();
    const full = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError");
      });

    // Act
    retryCopy(mine, id);
    full.mockRestore();
    const tab = await openTabCopy(mine, "Survey");

    // Assert
    expect(tab.found).toBeUndefined();
    expect(tab.setAside.map((copy) => copy.id)).toEqual([id]);
  });

  it("does not keep the form from opening when listing it never ends", async () => {
    // Arrange
    await crashWith("Mine");
    await crashOnRestore();
    // Its tidying up reads too, and has ended by now.
    await new Promise((resolve) => setTimeout(resolve, 20));
    // The first read of a tab looks for a copy to restore; the next one lists the others.
    const original = IDBObjectStore.prototype.get;
    let reads = 0;
    const stalled = vi
      .spyOn(IDBObjectStore.prototype, "get")
      .mockImplementation(function (this: IDBObjectStore, key) {
        const isTab = (key as string[])[0] === "tab";
        return isTab && ++reads === 2
          ? ({} as never)
          : original.call(this, key);
      });

    // Act
    const tab = await openTabCopy(mine, "Survey");
    stalled.mockRestore();

    // Assert
    expect(tab.setAside).toEqual([]);
  });
});
