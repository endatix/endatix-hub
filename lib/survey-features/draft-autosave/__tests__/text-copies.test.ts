// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteCopiesOf,
  deleteLeftCopies,
  hasKeptEdits,
  openTabCopy,
  unsavedFormsOf,
} from "../draft-copies";
import {
  DAY_MS,
  copies,
  copyOf,
  freshDevice,
  mine,
  page,
  scopeOf,
} from "./copies";

const broken = {
  text: '{"title": "Half',
  reason: "error" as const,
  baseHash: "seven",
};

/** A designer whose JSON tab holds text it cannot save, closed or killed. */
async function leaveText(text = broken.text, scope = mine) {
  const tab = await openTabCopy(scope, "Survey");
  await tab.keepText({ ...broken, text });
  page.closePage();
}

const textsFor = async (scope = mine) =>
  (await openTabCopy(scope, "Survey")).texts.map(({ text }) => text);

beforeEach(freshDevice);

describe("JSON text that could not be saved", () => {
  it("is there for the next designer of its author and form, with what is wrong and what it was typed on", async () => {
    // Arrange
    vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });
    await leaveText();

    // Act
    const other = await openTabCopy(scopeOf("bob"), "Survey");
    const own = await openTabCopy(mine, "Survey");
    vi.useRealTimers();

    // Assert
    expect(other.texts).toEqual([]);
    expect(own.texts).toEqual([
      { ...broken, id: expect.any(String), at: 1_000_000 },
    ]);
    expect(own.found).toBeUndefined();
  });

  it("is not offered while the tab that holds it is open", async () => {
    // Arrange
    const first = await openTabCopy(mine, "Survey");
    await first.keepText(broken);

    // Act
    const second = await openTabCopy(mine, "Survey");

    // Assert
    expect(second.texts).toEqual([]);
  });

  it("is kept once for a tab, as it was typed last, and stays when the survey is saved", async () => {
    // Arrange
    const tab = await openTabCopy(mine, "Survey");
    await tab.keep(copyOf("Mine"));
    await tab.keepText(broken);
    await tab.keepText({ ...broken, text: "later" });

    // Act
    await tab.clear();
    await tab.release();

    // Assert
    expect(await textsFor()).toEqual(["later"]);
  });

  it("is gone once the tab clears it", async () => {
    // Arrange
    const tab = await openTabCopy(mine, "Survey");
    await tab.keepText(broken);

    // Act
    await tab.clearText();
    await tab.release();

    // Assert
    expect(await textsFor()).toEqual([]);
  });

  it("is held by the designer that opens it, so that no second tab takes it", async () => {
    // Arrange
    await leaveText();
    const first = await openTabCopy(mine, "Survey");
    const second = await openTabCopy(mine, "Survey");

    // Act
    const byFirst = await first.adoptText(first.texts[0].id);
    const bySecond = await second.adoptText(second.texts[0].id);

    // Assert
    expect([byFirst, bySecond]).toEqual([first.texts[0], undefined]);
  });

  it("stays on the device until the designer that opened it saves or discards it", async () => {
    // Arrange
    await leaveText();
    const tab = await openTabCopy(mine, "Survey");
    await tab.adoptText(tab.texts[0].id);
    page.closePage();

    // Act
    const after = await textsFor();

    // Assert
    expect(after).toEqual([broken.text]);
  });

  it("is not overwritten by other text typed while it waits", async () => {
    // Arrange
    await leaveText("old");
    const tab = await openTabCopy(mine, "Survey");

    // Act
    await tab.keepText({ ...broken, text: "new" });
    page.closePage();

    // Assert
    expect((await textsFor()).sort()).toEqual(["new", "old"]);
  });

  it("is deleted when its author discards it", async () => {
    // Arrange
    await leaveText();
    const tab = await openTabCopy(mine, "Survey");

    // Act
    await tab.discardText(tab.texts[0].id);
    await tab.release();

    // Assert
    expect(await textsFor()).toEqual([]);
  });

  it("is deleted with the discarded changes of its form", async () => {
    // Arrange
    await leaveText();

    // Act
    await deleteLeftCopies(mine);

    // Assert
    expect(await textsFor()).toEqual([]);
  });

  it("counts as unsaved for the sign-out page and for a designer about to open", async () => {
    // Arrange
    await leaveText();

    // Act
    const forms = await unsavedFormsOf(["ann"]);
    const kept = await hasKeptEdits(mine, "{}");

    // Assert
    expect(forms).toEqual([{ formId: "42", name: "Survey" }]);
    expect(kept).toBe(true);
  });

  it("is deleted at sign-out, and an open designer stores none after it", async () => {
    // Arrange
    await leaveText("left");
    const open = await openTabCopy(mine, "Survey");
    await open.keepText(broken);

    // Act
    await deleteCopiesOf(["ann"]);
    const late = open.keepText(broken);

    // Assert
    await expect(late).rejects.toThrow();
    expect(await copies()).toEqual([]);
  });

  it("is deleted 30 days after it was typed", async () => {
    // Arrange
    const now = Date.now();
    vi.useFakeTimers({ now: now - 31 * DAY_MS, toFake: ["Date"] });
    await leaveText();
    vi.setSystemTime(now);

    // Act
    const found = await textsFor();

    // Assert
    expect(found).toEqual([]);
    await vi.waitFor(async () =>
      expect((await copies()).filter(([kind]) => kind === "text")).toEqual([]),
    );
    vi.useRealTimers();
  });

  it("is free for another tab when the tab that opens it cannot read it", async () => {
    // Arrange
    await leaveText();
    const first = await openTabCopy(mine, "Survey");
    const second = await openTabCopy(mine, "Survey");
    const [{ id }] = first.texts;
    const read = vi
      .spyOn(IDBObjectStore.prototype, "getAllKeys")
      .mockImplementationOnce(() => {
        throw new Error("The read failed.");
      });

    // Act
    await expect(first.adoptText(id)).rejects.toThrow();
    read.mockRestore();
    const bySecond = await second.adoptText(id);

    // Assert
    expect(bySecond?.text).toBe(broken.text);
  });
});
