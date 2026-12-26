// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import fixture from "@/packages/survey-journal/__tests__/fixtures/title-and-rename.json";
import { DraftAutosave, type WriteResult } from "../controller";
import { base, editor } from "./draft-editor-fixture";

it("keeps the exact device queue when a conflict is parked and the server changes again", async () => {
  const { controller, ports, stored, status } = editor();
  const mine = '{"title":"mine"}';
  const peer = {
    ...base,
    version: "9007199254740994",
    contentHash: "peer",
    jsonData: '{"title":"peer"}',
  };
  ports.send.mockResolvedValueOnce({ kind: "stale", head: peer });
  controller.edit(mine);
  const revision = controller.revision;
  await controller.flush();
  const queue = stored();

  controller.edit("{}");
  controller.recordJsonInput("invalid");
  expect(controller.applyProposal(mine, "{}", revision)).toBe(false);
  await controller.resume();
  await controller.flush();
  const latest = {
    ...peer,
    version: "9007199254740995",
    jsonData: '{"title":"latest"}',
  };
  await controller.resolveReviewed(false, peer, latest);
  expect(status()).toBe("conflict");
  expect(stored()).toEqual(queue);
  expect(editor(queue, latest).status()).toBe("recovery");
  expect(ports.send).toHaveBeenCalledTimes(1);
  expect(ports.load).not.toHaveBeenCalled();

  await controller.resolveReviewed(false, latest, latest);
  expect(ports.load).toHaveBeenCalledWith(latest.jsonData);
  expect(controller.isSaved).toBe(true);
});

it("keeps unreplayable journal records and the complete local canvas after reopening", async () => {
  const original = editor();
  const terminal = JSON.stringify({ ...fixture.terminal, title: "Unrecorded" });
  original.controller.edit(terminal, fixture.records);
  await original.controller.flush();
  expect(original.ports.send).not.toHaveBeenCalled();
  expect(original.status()).toBe("recovery");
  await original.controller.close();

  const reopened = editor(original.stored());
  expect(reopened.status()).toBe("recovery");
  expect(reopened.stored().edits[0]).toMatchObject({
    jsonData: terminal,
    records: fixture.records,
  });
  reopened.ports.send.mockResolvedValue({
    kind: "saved",
    head: { ...base, jsonData: terminal },
  });
  await reopened.controller.resolve(true);
  expect(reopened.ports.send.mock.calls).toEqual([
    [{ version: base.version, jsonData: terminal }],
  ]);
  expect(reopened.stored().edits).toEqual([]);
});

it("keeps zero-baseline edits across an identical-content identity change and writes only on explicit replacement", async () => {
  const seen = { ...base, version: "0", baselineToken: "a".repeat(64) };
  const next = { ...seen, baselineToken: "b".repeat(64) };
  const { controller, ports, status } = editor(DraftAutosave.empty(seen), seen);
  const mine = '{"title":"mine"}';
  ports.send
    .mockResolvedValueOnce({ kind: "stale", head: next })
    .mockResolvedValueOnce({
      kind: "saved",
      head: { ...next, version: "2", jsonData: mine },
    });
  controller.edit(mine);
  await controller.flush();
  expect(status()).toBe("conflict");
  expect(controller.localDocument).toBe(mine);
  expect(ports.send.mock.calls[0][0].baselineToken).toBe(seen.baselineToken);
  await controller.resolve(true);
  expect(ports.send.mock.calls[1][0]).toMatchObject({
    baselineToken: next.baselineToken,
    jsonData: mine,
  });
});

it("opens an old offline zero queue without assigning its edits a freshly read proof", async () => {
  const old = { ...base, version: "0" };
  const queue = {
    ...DraftAutosave.empty(old),
    edits: [{ saveNo: 1, jsonData: '{"old":1}', records: [] }],
    next: 2,
  };
  const { controller, ports, status } = editor(queue, {
    ...old,
    baselineToken: "a".repeat(64),
  });
  await controller.resume();
  expect(status()).toBe("recovery");
  expect(controller.localDocument).toBe('{"old":1}');
  expect(ports.send).not.toHaveBeenCalled();
});

it("corrects a definitive rejection with a whole replacement, retaining exact ambiguous retries", async () => {
  const { controller, ports, stored, status } = editor();
  ports.send
    .mockResolvedValueOnce({ kind: "rejected", message: "Invalid document" })
    .mockRejectedValueOnce(new Error("lost"))
    .mockResolvedValueOnce({
      kind: "saved",
      head: { ...base, version: "8", jsonData: "{}" },
    });
  controller.edit('{"bad":true}');
  await controller.flush();
  controller.edit("{}");
  await controller.resume();
  expect(stored().edits).toHaveLength(2);
  await controller.resume();
  expect(ports.send.mock.calls.map(([r]) => r.jsonData)).toEqual([
    '{"bad":true}',
    "{}",
    "{}",
  ]);
  expect(ports.send.mock.calls[2][0]).toEqual(ports.send.mock.calls[1][0]);
  expect(ports.send.mock.calls[1][0].batch).toBeUndefined();
  expect(stored().edits).toEqual([]);
  expect(status()).toBe("saved");
});

it("carries a storage choice on in memory when the device cannot store it, and says so", async () => {
  const { controller, ports, status, stored } = editor();
  controller.edit('{"mine":1}');
  const winner = {
    ...base,
    version: "9",
    contentHash: "remote",
    jsonData: '{"win":1}',
  };
  ports.send.mockResolvedValueOnce({ kind: "stale", head: winner });
  await controller.flush();
  ports.persist.mockRejectedValueOnce(new Error("quota"));
  await controller.resolve(false);
  const shown = ports.change.mock.calls.map(([view]) => view.status);
  expect(shown).toContain("unkept");
  expect(controller.editingPaused).toBe(false);
  expect(ports.load).toHaveBeenCalledWith(winner.jsonData);
  expect(status()).toBe("saved");
  expect(stored()).toMatchObject({ base: winner, edits: [] });
});

it("seals the corrective replacement before another keystroke can merge into its save number", async () => {
  const { controller, ports } = editor();
  const sent = Promise.withResolvers<WriteResult>();
  ports.send
    .mockResolvedValueOnce({ kind: "rejected", message: "Invalid document" })
    .mockReturnValueOnce(sent.promise)
    .mockResolvedValueOnce({
      kind: "saved",
      head: { ...base, version: "10", jsonData: '{"later":1}' },
    });
  controller.edit('{"bad":1}');
  await controller.flush();
  const held = Promise.withResolvers<void>();
  const stored = Promise.withResolvers<void>();
  ports.persist
    .mockImplementationOnce(async () => {})
    .mockImplementationOnce(async () => {
      stored.resolve();
      await held.promise;
    });
  controller.edit("{}");
  const correction = controller.resume();
  await stored.promise;
  controller.edit('{"corrected":2}');
  held.resolve();
  await vi.waitFor(() => expect(ports.send).toHaveBeenCalledTimes(2));
  controller.edit('{"later":1}');
  expect(ports.send.mock.calls[1][0].jsonData).toBe('{"corrected":2}');
  sent.resolve({
    kind: "saved",
    head: { ...base, version: "9", jsonData: '{"corrected":2}' },
  });
  await correction;
  expect(controller.localDocument).toBe('{"later":1}');
  await controller.flush();
  expect(ports.send.mock.calls[2][0]).toMatchObject({
    version: "9",
    jsonData: '{"later":1}',
  });
});

it("restores raw-only work without writing an older valid base over the peer head", async () => {
  const actual = { ...base, version: "23", jsonData: '{"peer":true}' };
  const pending = { ...DraftAutosave.empty(base), rawText: '{"raw":' };
  const { controller, ports } = editor(pending, actual);
  await controller.resolve(true);
  expect(controller.rawText).toBe('{"raw":');
  expect(controller.localDocument).toBe(actual.jsonData);
  expect(ports.send).not.toHaveBeenCalled();
});

it("protects an incomplete local buffer through reload and invalidates an AI reply even if valid JSON later matches", async () => {
  const { controller, ports, stored } = editor();
  const revision = controller.revision;
  controller.recordJsonInput('{"unfinished":');
  await controller.close();
  expect(ports.send).not.toHaveBeenCalled();
  const reopened = editor(stored());
  expect(reopened.status()).toBe("recovery");
  await reopened.controller.resolve(true);
  expect(reopened.status()).toBe("invalid");
  expect(reopened.controller.rawText).toBe('{"unfinished":');
  expect(reopened.controller.applyProposal(base.jsonData, "{}")).toBe(false);
  reopened.controller.recordJsonInput(base.jsonData, base.jsonData);
  expect(reopened.controller.applyProposal(base.jsonData, "{}", revision)).toBe(
    false,
  );
  await reopened.controller.close();
});

it("rebuilds snapshots against the cursor on an equal-hash 412", async () => {
  const { controller, ports } = editor();
  const remote = {
    ...base,
    version: "9007199254740994",
    recordsSinceSnapshot: 0,
  };
  ports.send
    .mockResolvedValueOnce({ kind: "stale", head: remote })
    .mockResolvedValueOnce({
      kind: "saved",
      head: { ...remote, jsonData: JSON.stringify(fixture.terminal) },
    });
  controller.edit(JSON.stringify(fixture.terminal), fixture.records);
  await controller.flush();
  const requests = ports.send.mock.calls.map(([request]) => request);
  expect(requests[0].batch?.snapshots).toHaveLength(1);
  expect(requests[1]).toMatchObject({
    version: remote.version,
    batch: { snapshots: [], records: fixture.records },
  });
});

it("stops on a changed document and replaces only when the editor chooses Keep mine", async () => {
  const { controller, ports, status } = editor();
  const remote = { ...base, version: "81", contentHash: "someone-else" };
  ports.send
    .mockResolvedValueOnce({ kind: "stale", head: remote })
    .mockResolvedValueOnce({ kind: "saved", head: remote });
  controller.edit(JSON.stringify(fixture.terminal), fixture.records);
  await controller.flush();
  expect(status()).toBe("conflict");
  await controller.resolve(true);
  expect(ports.send.mock.calls[1][0]).toEqual({
    version: "81",
    jsonData: JSON.stringify(fixture.terminal),
  });
});

it("resumes offline and expired-session saves in their original order", async () => {
  const { controller, ports, stored } = editor();
  ports.online.mockReturnValue(false);
  controller.edit('{"title":"one"}');
  await controller.flush();
  controller.edit('{"title":"two"}');
  await controller.flush();
  expect(ports.send).not.toHaveBeenCalled();
  ports.online.mockReturnValue(true);
  ports.send
    .mockResolvedValueOnce({ kind: "auth", message: "Sign in" })
    .mockResolvedValueOnce({
      kind: "saved",
      head: { ...base, version: "9007199254740994" },
    })
    .mockResolvedValueOnce({
      kind: "saved",
      head: { ...base, version: "9007199254740995" },
    });
  await controller.resume();
  expect(stored().edits).toHaveLength(2);
  await controller.resume();
  expect(ports.send.mock.calls.map(([r]) => [r.version, r.jsonData])).toEqual([
    [base.version, '{"title":"one"}'],
    [base.version, '{"title":"one"}'],
    ["9007199254740994", '{"title":"two"}'],
  ]);
});

it("never reapplies an uncertain save after a 401 and an equal-hash stale reply", async () => {
  const { controller, ports, status } = editor();
  controller.edit(base.jsonData, [
    { ...fixture.records[0], payload: { target: "/title", value: "" } },
  ]);
  ports.send
    .mockRejectedValueOnce(new Error("Response lost"))
    .mockResolvedValueOnce({ kind: "auth", message: "Sign in" })
    .mockResolvedValueOnce({
      kind: "stale",
      head: { ...base, version: "9007199254740996" },
    });
  await controller.flush();
  await controller.resume();
  await controller.resume();
  expect(status()).toBe("conflict");
  expect(ports.send.mock.calls.map(([request]) => request)).toEqual(
    Array(3).fill(ports.send.mock.calls[0][0]),
  );
});

it("discards only the local queue when the reader chooses the server copy", async () => {
  const local = editor();
  local.ports.online.mockReturnValue(false);
  local.controller.edit('{"title":"Unsynced"}');
  await local.controller.flush();
  await local.controller.close();

  const reopened = editor(local.stored());
  await reopened.controller.resolve(false);
  expect(reopened.ports.load).toHaveBeenCalledWith(base.jsonData);
  expect(reopened.ports.send).not.toHaveBeenCalled();
  expect(reopened.stored().edits).toEqual([]);
});

it("keeps newer local edits when an assistant reply arrives for an older draft", async () => {
  const local = editor();
  local.ports.online.mockReturnValue(false);
  local.controller.edit('{"title":"Typed after prompt"}');
  expect(
    local.controller.applyProposal(
      base.jsonData,
      '{"title":"Assistant reply"}',
    ),
  ).toBe(false);
  await local.controller.flush();
  expect(local.stored().edits[0].jsonData).toBe(
    '{"title":"Typed after prompt"}',
  );
  expect(
    local.controller.applyProposal(
      local.controller.localDocument,
      '{"title":"Fresh suggestion"}',
    ),
  ).toBe(true);
  await local.controller.close();
  expect(local.stored().edits.at(-1)?.jsonData).toBe(
    '{"title":"Fresh suggestion"}',
  );
});

it("keeps saving through a one-off storage failure after a corrected save, without recovery", async () => {
  const { controller, ports, status } = editor();
  ports.send
    .mockResolvedValueOnce({ kind: "rejected", message: "Invalid document" })
    .mockResolvedValueOnce({
      kind: "saved",
      head: { ...base, version: "8", jsonData: "{}" },
    });
  controller.edit('{"bad":true}');
  await controller.flush();
  controller.edit("{}");
  ports.persist
    .mockResolvedValueOnce()
    .mockResolvedValueOnce()
    .mockRejectedValueOnce(new Error("quota"));
  await controller.resume();
  expect(status()).toBe("saved");
  expect(controller.editingPaused).toBe(false);
});

it("keeps the tab's save numbers and seqs when it opens again with nothing pending", async () => {
  const { controller, ports } = editor();
  ports.send.mockResolvedValue({
    kind: "saved",
    head: { ...base, version: "8", jsonData: '{"a":1}' },
  });
  controller.edit('{"a":1}', [{ seq: 4 }]);
  await controller.flush();
  controller.open({ ...base, version: "8", jsonData: '{"a":1}' });
  expect(controller.lastSeq).toBe(4);
});

it("shows saved once a corrected replacement is acknowledged", async () => {
  const { controller, ports, status, stored } = editor();
  ports.send
    .mockResolvedValueOnce({ kind: "rejected", message: "Invalid document" })
    .mockResolvedValueOnce({
      kind: "saved",
      head: { ...base, version: "8", jsonData: "{}" },
    });
  controller.edit('{"bad":true}');
  await controller.flush();
  controller.edit("{}");
  await controller.resume();
  expect(stored().edits).toEqual([]);
  expect(status()).toBe("saved");
});

it("keeps a journal that misses the document for recovery even with no interior snapshot", async () => {
  const fresh = { ...base, recordsSinceSnapshot: 0 };
  const { controller, ports, status } = editor(
    DraftAutosave.empty(fresh),
    fresh,
  );
  controller.edit(
    JSON.stringify({ ...fixture.terminal, title: "Unrecorded" }),
    fixture.records,
  );
  await controller.flush();
  expect(status()).toBe("recovery");
  expect(ports.send).not.toHaveBeenCalled();
});

it("keeps sending while this device cannot store edits, and says they are not kept", async () => {
  const { controller, ports } = editor();
  ports.persist.mockRejectedValue(new Error("quota"));
  ports.send.mockResolvedValue({
    kind: "saved",
    head: { ...base, version: "8", jsonData: '{"a":1}' },
  });
  controller.edit('{"a":1}');
  await controller.flush();
  expect(ports.send).toHaveBeenCalledOnce();
  expect(ports.change.mock.lastCall?.[0]).toMatchObject({
    status: "unkept",
    message: "Not kept on this device.",
  });
  ports.persist.mockResolvedValue();
  controller.edit('{"a":2}');
  ports.send.mockResolvedValue({
    kind: "saved",
    head: { ...base, version: "9", jsonData: '{"a":2}' },
  });
  await controller.flush();
  expect(ports.change.mock.lastCall?.[0].status).toBe("saved");
});

it("sends an edit sealed while the emptied queue is being stored", async () => {
  const { controller, ports } = editor();
  ports.send.mockImplementation(async (request) => ({
    kind: "saved",
    head: {
      ...base,
      version: String(Number(request.version.slice(-3)) + 1),
      jsonData: request.jsonData,
    },
  }));
  controller.edit('{"a":1}');
  const settling = Promise.withResolvers<void>();
  const held = Promise.withResolvers<void>();
  // The acknowledgement stores the emptied queue first; the settle stores it again.
  let emptyWrites = 0;
  ports.persist.mockImplementation(async (queue) => {
    if (queue.edits.length || ++emptyWrites !== 2) return;
    settling.resolve();
    await held.promise;
  });
  const first = controller.flush();
  await settling.promise;
  controller.edit('{"a":2}');
  const second = controller.flush();
  held.resolve();
  await Promise.all([first, second]);
  expect(ports.send.mock.calls.map(([request]) => request.jsonData)).toEqual([
    '{"a":1}',
    '{"a":2}',
  ]);
  expect(controller.hasLocalWork).toBe(false);
});

it("treats a second equal-hash 412 in one drain as a conflict instead of rebasing again", async () => {
  const { controller, ports, status } = editor();
  const moved = (version: string) => ({
    kind: "stale" as const,
    head: { ...base, version },
  });
  ports.send
    .mockResolvedValueOnce(moved("9007199254740994"))
    .mockResolvedValueOnce(moved("9007199254740995"))
    .mockResolvedValue(moved("9007199254740996"));
  controller.edit('{"mine":1}');
  await controller.flush();
  expect(ports.send).toHaveBeenCalledTimes(2);
  expect(status()).toBe("conflict");
});

it.each([
  ["a conflict", "conflict"],
  ["an unreplayable journal", "recovery"],
])(
  "saves what reached the canvas during %s when the author keeps it",
  async (_, paused) => {
    // Arrange
    const { controller, ports, status } = editor();
    const peer = { ...base, version: "9007199254740994", contentHash: "peer" };
    if (paused === "conflict") {
      ports.send.mockResolvedValueOnce({ kind: "stale", head: peer });
      controller.edit('{"title":"mine"}');
    } else controller.edit('{"title":"unrecorded"}', fixture.records);
    await controller.flush();
    expect(status()).toBe(paused);
    controller.edit('{"title":"late"}');
    ports.send.mockImplementation(async ({ jsonData }) => ({
      kind: "saved",
      head: { ...peer, version: "9007199254740995", jsonData },
    }));

    // Act
    await controller.resolve(true);

    // Assert
    expect(ports.send.mock.lastCall![0].jsonData).toBe('{"title":"late"}');
    expect(controller.localDocument).toBe('{"title":"late"}');
    expect(controller.isSaved).toBe(true);
  },
);

it("forgets what reached the canvas during a conflict when the author takes the other draft", async () => {
  // Arrange
  const { controller, ports } = editor();
  const peer = {
    ...base,
    version: "9007199254740994",
    jsonData: '{"title":"peer"}',
  };
  controller.publicationConflict(peer);
  controller.edit('{"title":"late"}');

  // Act
  await controller.resolve(false);

  // Assert
  expect(ports.load).toHaveBeenLastCalledWith(peer.jsonData);
  expect(ports.send).not.toHaveBeenCalled();
  expect(controller.localDocument).toBe(peer.jsonData);
});
