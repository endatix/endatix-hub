// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import fixture from "@/packages/survey-journal/__tests__/fixtures/title-and-rename.json";
import { base, editor } from "./draft-editor-fixture";

const winner = {
  ...base,
  version: "9007199254740999",
  contentHash: "remote",
  jsonData: '{"win":1}',
};

async function inConflict() {
  const session = editor();
  session.ports.send.mockResolvedValueOnce({ kind: "stale", head: winner });
  session.controller.edit('{"mine":1}');
  await session.controller.flush();
  return session;
}

it("leaves what the canvas took during the conflict on screen after Keep mine", async () => {
  const { controller, ports } = await inConflict();
  controller.edit('{"mine":1,"during":"conflict"}');
  await controller.resolve(true);
  expect(ports.load).not.toHaveBeenCalled();
  expect(controller.localDocument).toBe('{"mine":1,"during":"conflict"}');
});

it("saves a value that reached the canvas while the choice was being stored", async () => {
  // Arrange
  const { controller, ports } = await inConflict();
  const held = Promise.withResolvers<void>();
  ports.persist.mockReturnValueOnce(held.promise);
  const choosing = controller.resolve(true);
  await vi.waitFor(() =>
    expect(ports.persist.mock.lastCall?.[0].base).toEqual(winner),
  );

  // Act
  controller.edit('{"mine":"late"}');
  held.resolve();
  await choosing;

  // Assert
  expect(ports.load).not.toHaveBeenCalled();
  expect(ports.send.mock.lastCall![0].jsonData).toBe('{"mine":"late"}');
});

it("keeps the canvas after Keep mine when it took no edits during the conflict", async () => {
  const { controller, ports } = await inConflict();
  await controller.resolve(true);
  expect(ports.load).not.toHaveBeenCalled();
});

it("resolves to nothing when the editor closes while the choice is stored", async () => {
  const { controller, ports } = await inConflict();
  const held = Promise.withResolvers<void>();
  ports.persist.mockReturnValueOnce(held.promise);
  const choosing = controller.resolve(false);
  await vi.waitFor(() =>
    expect(ports.persist.mock.lastCall?.[0].base).toEqual(winner),
  );
  const closing = controller.close();
  held.resolve();
  await Promise.all([choosing, closing]);
  expect(ports.load).not.toHaveBeenCalled();
  expect(ports.send).toHaveBeenCalledOnce();
});

it("closes after a device write failed", async () => {
  const { controller, ports } = editor();
  ports.persist.mockRejectedValueOnce(new Error("quota"));
  controller.edit('{"mine":1}');
  await expect(controller.close()).resolves.toBeUndefined();
});

it("starts editing again when it opens with nothing pending after a conflict", () => {
  const { controller, status } = editor();
  controller.publicationConflict(winner);
  controller.open(base);
  expect(controller.editingPaused).toBe(false);
  expect(status()).toBe("saved");
});

it("reloads the canvas when it opens with nothing pending after taking edits during a conflict", () => {
  const { controller, ports } = editor();
  controller.publicationConflict(winner);
  controller.edit('{"during":"conflict"}');
  controller.open(base);
  expect(ports.load).toHaveBeenCalledExactlyOnceWith(base.jsonData);
  expect(controller.hasLocalWork).toBe(false);
});

it("takes assistant proposals again when it opens with nothing pending after a conflict", () => {
  const { controller } = editor();
  controller.publicationConflict(winner);
  controller.open(base);
  expect(controller.editSignal.aborted).toBe(false);
});

it("takes assistant proposals again when it opens to send local work after a conflict", async () => {
  const { controller, ports } = editor();
  controller.edit('{"mine":1}');
  controller.publicationConflict(winner);
  controller.open({ ...base, jsonData: '{"mine":1}' });
  expect(ports.load).toHaveBeenCalledWith('{"mine":1}');
  expect(controller.editSignal.aborted).toBe(false);
  await controller.close();
});

it("keeps proposals cancelled when it opens after closing", async () => {
  const { controller } = editor();
  controller.publicationConflict(winner);
  await controller.close();
  controller.open(base);
  expect(controller.editSignal.aborted).toBe(true);
});

it("leaves a newer conflict from a review in place when it lands while the choice is stored", async () => {
  const { controller, ports } = await inConflict();
  const newer = {
    ...winner,
    version: "9007199254741000",
    contentHash: "newer",
  };
  const held = Promise.withResolvers<void>();
  ports.persist.mockReturnValueOnce(held.promise);
  const choosing = controller.resolve(false);
  await vi.waitFor(() =>
    expect(ports.persist.mock.lastCall?.[0].base).toEqual(winner),
  );
  expect(controller.reviewHead(winner, newer)).toBe(false);
  held.resolve();
  await choosing;
  expect(controller.editingPaused).toBe(true);
  expect(controller.serverMoved).toBe(true);
  expect(ports.load).not.toHaveBeenCalled();
  const written = ports.persist.mock.lastCall?.[0];
  expect(written?.edits.at(-1)?.jsonData).toBe('{"mine":1}');
  expect(written?.base).toEqual(controller.savedHead);
  expect(written?.base).not.toEqual(winner);
});

it("leaves a publication conflict in place when it lands while the choice is stored", async () => {
  const { controller, ports } = await inConflict();
  const published = {
    ...winner,
    version: "9007199254741000",
    contentHash: "pub",
  };
  const held = Promise.withResolvers<void>();
  ports.persist.mockReturnValueOnce(held.promise);
  const choosing = controller.resolve(false);
  await vi.waitFor(() =>
    expect(ports.persist.mock.lastCall?.[0].base).toEqual(winner),
  );
  controller.publicationConflict(published);
  held.resolve();
  await choosing;
  expect(controller.editingPaused).toBe(true);
  expect(ports.load).not.toHaveBeenCalled();
  const written = ports.persist.mock.lastCall?.[0];
  expect(written?.edits.at(-1)?.jsonData).toBe('{"mine":1}');
  expect(written?.base).toEqual(controller.savedHead);
  expect(written?.base).not.toEqual(winner);
});

it("cancels pending assistant proposals when the journal goes to recovery", async () => {
  const { controller, status } = editor();
  const terminal = JSON.stringify({ ...fixture.terminal, title: "Unrecorded" });
  controller.edit(terminal, fixture.records);
  const signal = controller.editSignal;
  const revision = controller.revision;
  await controller.flush();
  expect(status()).toBe("recovery");
  expect(signal.aborted).toBe(true);
  expect(controller.revision).toBeGreaterThan(revision);
});

it.each([
  ["counts as unsaved", '{"mine":1}', true],
  ["does not count when it is the draft itself", "{ not JSON", false],
])(
  "a change refused over a saved draft that is not JSON %s",
  async (_, refused, isUnsaved) => {
    // Arrange
    const { controller } = editor();
    controller.open({ ...base, version: "9", jsonData: "{ not JSON" });
    controller.publicationConflict(winner);

    // Act
    controller.edit(refused);

    // Assert
    expect(controller.onScreen).toBe(refused);
    expect(controller.hasUnsavedWork).toBe(isUnsaved);
  },
);
