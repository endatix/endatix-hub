// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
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
const published = {
  ...unsaved,
  baselineToken: "b".repeat(64),
  activeNumber: 2,
};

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

describe("the reason of a refused save", () => {
  const REASON = "Question 'q' has no type";

  async function refused() {
    const session = editor();
    session.ports.send.mockResolvedValueOnce({
      kind: "rejected",
      message: REASON,
    });
    session.controller.edit('{"bad":1}');
    await session.controller.flush();
    const shown = () => session.ports.change.mock.lastCall?.[0];
    return { ...session, shown };
  }

  it("is shown again, without another request, when saving is tried again", async () => {
    // Arrange
    const { controller, ports, shown } = await refused();

    // Act
    await controller.resume();

    // Assert
    expect(shown()).toMatchObject({ status: "error", message: REASON });
    expect(controller.refusal).toBe(REASON);
    expect(ports.send).toHaveBeenCalledOnce();
  });

  it("is shown again after the browser was offline", async () => {
    // Arrange
    const { controller, ports, shown } = await refused();
    ports.online.mockReturnValue(false);
    await controller.resume();
    expect(shown()?.status).toBe("offline");
    ports.online.mockReturnValue(true);

    // Act
    await controller.resume();

    // Assert
    expect(shown()).toMatchObject({ status: "error", message: REASON });
  });

  it("is shown again when an edit is taken back to the refused survey", async () => {
    // Arrange
    const { controller, ports, shown } = await refused();
    controller.edit('{"other":1}');
    controller.edit('{"bad":1}');

    // Act
    await controller.flush();

    // Assert
    expect(shown()).toMatchObject({ status: "error", message: REASON });
    expect(ports.send).toHaveBeenCalledOnce();
  });

  it("is gone once the form is corrected, also when that save fails for another reason", async () => {
    // Arrange
    const { controller, ports, shown } = await refused();
    ports.send
      .mockResolvedValueOnce({ kind: "error", message: "Server down" })
      .mockResolvedValueOnce(savedAs("9007199254741010", "{}"));

    // Act
    controller.edit("{}");
    await controller.flush();

    // Assert
    expect(shown()).toMatchObject({ status: "error", message: "Server down" });
    expect(controller.refusal).toBeUndefined();
    await controller.resume();
    expect(shown()?.status).toBe("saved");
  });

  it("does not hold back a correction made before the refusal arrived", async () => {
    // Arrange
    const { controller, ports, status } = editor();
    const answer = Promise.withResolvers<WriteResult>();
    ports.send
      .mockReturnValueOnce(answer.promise)
      .mockResolvedValueOnce(savedAs("9007199254741010", "{}"));
    controller.edit('{"bad":1}');
    const saving = controller.flush();
    await vi.waitFor(() => expect(ports.send).toHaveBeenCalledOnce());
    controller.edit("{}");
    void controller.flush();

    // Act
    answer.resolve({ kind: "rejected", message: REASON });
    await saving;

    // Assert
    expect(ports.send.mock.lastCall![0].jsonData).toBe("{}");
    expect(status()).toBe("saved");
    const messages = ports.change.mock.calls.map(([view]) => view.message);
    expect(messages).not.toContain(REASON);
  });

  it("is the last one when a waiting correction is refused in turn", async () => {
    // Arrange
    const { controller, ports } = editor();
    const answer = Promise.withResolvers<WriteResult>();
    ports.send
      .mockReturnValueOnce(answer.promise)
      .mockResolvedValueOnce({ kind: "rejected", message: "Still wrong" });
    controller.edit('{"bad":1}');
    const saving = controller.flush();
    await vi.waitFor(() => expect(ports.send).toHaveBeenCalledOnce());
    controller.edit('{"bad":2}');
    void controller.flush();

    // Act
    answer.resolve({ kind: "rejected", message: REASON });
    await saving;
    await controller.resume();

    // Assert
    expect(ports.send).toHaveBeenCalledTimes(2);
    expect(controller.refusal).toBe("Still wrong");
    expect(ports.change.mock.lastCall?.[0]).toMatchObject({
      status: "error",
      message: "Still wrong",
    });
  });

  it("gives way to the size when the correction is too large to send", async () => {
    // Arrange
    const { controller, ports, shown } = await refused();
    controller.edit(JSON.stringify({ title: "x".repeat(21_000_000) }));
    await controller.flush();
    expect(shown()?.status).toBe("tooLarge");
    const { message } = shown()!;

    // Act
    await controller.resume();

    // Assert
    expect(shown()).toMatchObject({ status: "tooLarge", message });
    expect(controller.refusal).toBe(message);
    expect(ports.send).toHaveBeenCalledOnce();
  });
});
