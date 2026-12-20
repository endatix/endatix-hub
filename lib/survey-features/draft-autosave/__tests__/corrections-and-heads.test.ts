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
