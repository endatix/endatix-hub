import { expect, it } from "vitest";
import { base, editor } from "./draft-editor-fixture";
import { DraftAutosave, type WriteResult } from "../controller";

const peer = {
  ...base,
  version: "9007199254740994",
  contentHash: "peer",
  jsonData: "{}",
};

it("saves the survey on screen over a refused publish when the author keeps it", async () => {
  // Arrange: a refused publish finds every edit saved, so nothing is queued.
  const { controller, ports } = editor();
  ports.send.mockImplementation(async ({ jsonData }) => ({
    kind: "saved",
    head: { ...peer, version: "9007199254740995", jsonData },
  }));
  controller.publicationConflict(peer);
  // Act
  await controller.resolveReviewed(true, peer, peer);
  // Assert
  expect(ports.send).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ version: peer.version, jsonData: base.jsonData }),
  );
  expect(ports.load).not.toHaveBeenCalled();
  expect(controller.isSaved).toBe(true);
});

it("stops a prepared autosave when another action reports a conflict before transmission", async () => {
  // Arrange
  const { controller, ports, status } = editor();
  const persisted = Promise.withResolvers<void>();
  ports.persist.mockImplementationOnce(() => persisted.promise);
  controller.edit('{"title":"mine"}');
  const saving = controller.flush();
  // Act
  controller.publicationConflict(peer);
  persisted.resolve();
  await saving;
  // Assert
  expect(ports.send).not.toHaveBeenCalled();
  expect(status()).toBe("conflict");
});

it("keeps the conflict and its queue when an in-flight write finishes after the pause", async () => {
  // Arrange
  const { controller, ports, status, stored } = editor();
  const response = Promise.withResolvers<WriteResult>();
  const sent = Promise.withResolvers<void>();
  ports.send.mockImplementationOnce(() => {
    sent.resolve();
    return response.promise;
  });
  controller.edit('{"title":"mine"}');
  const saving = controller.flush();
  await sent.promise;
  const queue = stored();
  // Act
  controller.publicationConflict(peer);
  response.resolve({ kind: "offline", message: "Connection lost" });
  await saving;
  // Assert
  expect(status()).toBe("conflict");
  expect(stored()).toEqual(queue);
  await controller.resolveReviewed(false, peer, peer);
  expect(stored().next).toBe(queue.next);
});

it("tells a moved server document from a same-content conflict", () => {
  // Arrange
  const moved = editor();
  const sameContent = editor();
  const zero = { ...base, version: "0", baselineToken: "a".repeat(64) };
  const reissued = editor(DraftAutosave.empty(zero), zero);
  const unmoved = moved.controller.serverMoved;

  // Act
  moved.controller.publicationConflict(peer);
  sameContent.controller.publicationConflict({
    ...base,
    version: "9007199254740994",
  });
  reissued.controller.publicationConflict({
    ...zero,
    baselineToken: "b".repeat(64),
  });

  // Assert
  expect(unmoved).toBe(false);
  expect(moved.controller.serverMoved).toBe(true);
  expect(sameContent.controller.serverMoved).toBe(false);
  expect(reissued.controller.serverMoved).toBe(true);
});
