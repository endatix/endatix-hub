// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import type { WriteResult } from "../controller";
import { base, editor } from "./draft-editor-fixture";

const savedAs = (version: string, jsonData: string): WriteResult => ({
  kind: "saved",
  head: { ...base, version, jsonData },
});

async function correcting(answer: WriteResult) {
  const session = editor();
  session.ports.send
    .mockResolvedValueOnce({ kind: "rejected", message: "Invalid document" })
    .mockResolvedValueOnce(answer)
    .mockResolvedValue(savedAs("9007199254741010", "{}"));
  session.controller.edit('{"bad":1}');
  await session.controller.flush();
  session.controller.edit("{}");
  await session.controller.resume();
  return session;
}

it("sends the correction again, not the rejected document, after a 401", async () => {
  const { controller, ports, stored, status } = await correcting({
    kind: "auth",
    message: "Sign in again",
  });
  await controller.resume();
  const sent = ports.send.mock.calls.map(([request]) => request.jsonData);
  expect(sent).toEqual(['{"bad":1}', "{}", "{}"]);
  expect(stored().edits).toEqual([]);
  expect(status()).toBe("saved");
});

it("rebuilds the correction, not the rejected document, on an equal-hash 412", async () => {
  const moved = { ...base, version: "9007199254740999" };
  const { ports, stored } = await correcting({ kind: "stale", head: moved });
  expect(ports.send.mock.calls[2][0]).toMatchObject({
    version: moved.version,
    jsonData: "{}",
  });
  expect(stored().edits).toEqual([]);
});

it("leaves storage and the message alone when the head did not change", async () => {
  const { controller, ports } = editor();
  ports.send.mockResolvedValueOnce({ kind: "error", message: "Server down" });
  controller.edit('{"mine":1}');
  await controller.flush();
  const writes = ports.persist.mock.calls.length;
  await controller.refreshPublishedHead(controller.savedHead);
  expect(ports.persist).toHaveBeenCalledTimes(writes);
  await controller.refreshPublishedHead({
    ...base,
    version: "9007199254740999",
    activeNumber: 2,
  });
  expect(ports.change.mock.lastCall?.[0]).toMatchObject({
    status: "error",
    message: "Server down",
    head: { activeNumber: 2 },
  });
});

it("shows an invalid JSON buffer once the device stores edits again", async () => {
  const { controller, ports, status } = editor();
  ports.send.mockImplementation(async (request) =>
    savedAs("9007199254740999", request.jsonData),
  );
  ports.persist.mockRejectedValue(new Error("quota"));
  controller.edit('{"a":1}');
  await controller.flush();
  expect(status()).toBe("unkept");
  ports.persist.mockImplementation(async () => {});
  controller.recordJsonInput('{"a":');
  await vi.waitFor(() => expect(status()).toBe("invalid"));
});

it("keeps a newer published badge when an older save is acknowledged late", async () => {
  const { controller, ports } = editor();
  const sent = Promise.withResolvers<WriteResult>();
  ports.send.mockReturnValueOnce(sent.promise);
  controller.edit('{"mine":1}');
  const saving = controller.flush();
  await vi.waitFor(() => expect(ports.send).toHaveBeenCalledOnce());
  await controller.refreshPublishedHead({
    ...base,
    version: "9007199254741002",
    activeNumber: 2,
    hasUnpublishedChanges: true,
  });
  sent.resolve({
    kind: "saved",
    head: {
      ...base,
      version: "9007199254741001",
      jsonData: '{"mine":1}',
      activeNumber: 1,
      hasUnpublishedChanges: true,
    },
  });
  await saving;
  expect(controller.savedHead).toMatchObject({
    version: "9007199254741001",
    activeNumber: 2,
  });
});

const unsaved = { ...base, version: "0", baselineToken: "a".repeat(64) };
const published = { ...unsaved, baselineToken: "b".repeat(64), activeNumber: 2 };

it("saves an edit on the version that someone else published, when the survey is the same", async () => {
  // Arrange
  const { controller, ports, status } = editor(undefined, unsaved);
  ports.send
    .mockResolvedValueOnce({ kind: "stale", head: published })
    .mockImplementation(async ({ jsonData }) => savedAs("1", jsonData));
  controller.edit('{"mine":1}');

  // Act
  await controller.flush();

  // Assert
  expect(ports.send.mock.calls.map(([request]) => request)).toMatchObject([
    { version: "0", baselineToken: unsaved.baselineToken },
    {
      version: "0",
      baselineToken: published.baselineToken,
      jsonData: '{"mine":1}',
    },
  ]);
  expect(status()).toBe("saved");
});

it("asks about an unsaved draft whose survey someone else changed and published", async () => {
  // Arrange
  const { controller, ports, status } = editor(undefined, unsaved);
  const theirs = { ...published, contentHash: "theirs" };
  ports.send.mockResolvedValueOnce({ kind: "stale", head: theirs });
  controller.edit('{"mine":1}');

  // Act
  await controller.flush();

  // Assert
  expect(ports.send).toHaveBeenCalledTimes(1);
  expect(status()).toBe("conflict");
});

it("asks when the version of an unsaved draft changes again during the same save", async () => {
  // Arrange
  const { controller, ports, status } = editor(undefined, unsaved);
  const again = { ...published, baselineToken: "c".repeat(64) };
  ports.send
    .mockResolvedValueOnce({ kind: "stale", head: published })
    .mockResolvedValue({ kind: "stale", head: again });
  controller.edit('{"mine":1}');

  // Act
  await controller.flush();

  // Assert
  expect(ports.send).toHaveBeenCalledTimes(2);
  expect(status()).toBe("conflict");
});

it.each([
  ["whose answer was lost", false],
  ["that the server had acknowledged", true],
])("asks about a save of an unsaved draft %s", async (_, acknowledged) => {
  // Arrange
  const { controller, ports, status } = editor(undefined, unsaved);
  if (!acknowledged)
    ports.send.mockRejectedValueOnce(new Error("Response lost"));
  ports.send.mockResolvedValueOnce({
    kind: "stale",
    head: published,
    acknowledged,
  });
  controller.edit('{"mine":1}');

  // Act
  await controller.flush();
  if (!acknowledged) await controller.resume();

  // Assert
  expect(ports.send).toHaveBeenCalledTimes(acknowledged ? 1 : 2);
  expect(status()).toBe("conflict");
});
