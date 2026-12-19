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

it("resets only the confirmed draft and reopens the live document without recovery", async () => {
  const changed = { ...base, activeNumber: 2, hasUnpublishedChanges: true };
  const live = {
    ...changed,
    version: "9007199254740994",
    jsonData: "{}",
    hasUnpublishedChanges: false,
  };
  const { controller, ports, stored } = editor(
    DraftAutosave.empty(changed),
    changed,
  );
  const discard = vi.fn(async () => ({ kind: "saved" as const, head: live }));
  await expect(controller.discard(changed, discard)).resolves.toMatchObject({
    kind: "saved",
  });
  expect(discard).toHaveBeenCalledWith({
    version: changed.version,
    baselineToken: undefined,
  });
  expect(ports.load).toHaveBeenCalledWith("{}");
  expect(stored()).toEqual(DraftAutosave.empty(live));
  expect(editor(stored(), live).status()).toBe("saved");
});

it("preserves edits arriving during discard without sending them over the reset", async () => {
  const changed = { ...base, activeNumber: 1, hasUnpublishedChanges: true };
  const { controller, ports, stored, status } = editor(
    DraftAutosave.empty(changed),
    changed,
  );
  const reply = Promise.withResolvers<WriteResult>();
  const send = vi.fn(() => reply.promise);
  const reset = controller.discard(changed, send);
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  await expect(controller.discard(changed, send)).resolves.toMatchObject({
    kind: "error",
  });
  controller.edit('{"title":"new edit"}');
  await controller.flush();
  await vi.waitFor(() =>
    expect(stored().edits[0].jsonData).toContain("new edit"),
  );
  reply.resolve({
    kind: "saved",
    head: { ...changed, version: "9007199254740994", jsonData: "{}" },
  });
  await reset;
  expect(status()).toBe("conflict");
  expect(controller.localDocument).toContain("new edit");
  expect(ports.send).not.toHaveBeenCalled();
  expect(ports.load).not.toHaveBeenCalled();
  await controller.close();
});

it("continues the tab's save numbers after discard so an earlier journal batch cannot be replayed", async () => {
  const changed = { ...base, activeNumber: 1, hasUnpublishedChanges: true };
  const { controller, ports, stored } = editor(
    DraftAutosave.empty(changed),
    changed,
  );
  ports.send.mockResolvedValue({
    kind: "saved",
    head: { ...changed, version: "9007199254740994", jsonData: '{"new":true}' },
  });
  controller.edit('{"new":true}');
  await controller.flush();
  expect(stored().next).toBe(2);
  const reset = {
    ...changed,
    version: "9007199254740995",
    jsonData: "{}",
    hasUnpublishedChanges: false,
  };
  await controller.discard(controller.savedHead, async () => ({
    kind: "saved",
    head: reset,
  }));
  controller.edit('{"next":true}');
  await controller.close();
  expect(stored().edits[0].saveNo).toBe(2);
});

it("keeps the acknowledged reset head when local cleanup fails and retry later succeeds", async () => {
  const changed = { ...base, activeNumber: 1, hasUnpublishedChanges: true };
  const { controller, ports, status } = editor(
    DraftAutosave.empty(changed),
    changed,
  );
  const reset = {
    ...changed,
    version: "9007199254740994",
    jsonData: "{}",
    hasUnpublishedChanges: false,
  };
  ports.persist.mockRejectedValueOnce(new Error("storage unavailable"));
  expect(
    (
      await controller.discard(changed, async () => ({
        kind: "saved",
        head: reset,
      }))
    ).kind,
  ).toBe("error");
  expect(status()).toBe("error");
  expect(ports.load).toHaveBeenCalledWith("{}");
  await controller.resume();
  expect(controller.isSaved).toBe(true);
  expect(controller.savedHead).toBe(reset);
  expect(ports.send).not.toHaveBeenCalled();
});

it("keeps the exact zero-baseline observation and does not load a 412 winner automatically", async () => {
  const seen = {
    ...base,
    version: "0",
    baselineToken: "a".repeat(64),
    activeNumber: 2,
    hasUnpublishedChanges: true,
  };
  const { controller, ports } = editor(DraftAutosave.empty(seen), seen);
  const winner = { ...seen, baselineToken: "b".repeat(64) };
  const discard = vi.fn(async () => ({ kind: "stale" as const, head: winner }));
  expect((await controller.discard(winner, discard)).kind).toBe("error");
  expect(await controller.discard(seen, discard)).toEqual({
    kind: "stale",
    head: winner,
  });
  expect(discard.mock.calls).toEqual([
    [{ version: "0", baselineToken: seen.baselineToken }],
  ]);
  expect(controller.savedHead).toBe(seen);
  expect(ports.load).not.toHaveBeenCalled();
});

it("keeps local work for explicit recovery when a 412 winner cannot be read", async () => {
  const changed = { ...base, activeNumber: 2, hasUnpublishedChanges: true };
  const { controller, ports, stored } = editor(
    DraftAutosave.empty(changed),
    changed,
  );
  await controller.discard(changed, async () => ({ kind: "stale" }));
  controller.edit('{"title":"new work"}');
  await controller.resume();
  await controller.reloadAfterDiscard(vi.fn());
  expect(controller.needsDiscardReload).toBe(true);
  expect(ports.send).not.toHaveBeenCalled();
  expect(stored().recovery).toBe(true);
  expect(stored().edits[0].jsonData).toContain("new work");
  await controller.close();
  expect(editor(stored(), changed).status()).toBe("recovery");
});

it("does not navigate when a newer edit arrives while preparing recovery for reload", async () => {
  const changed = { ...base, activeNumber: 2, hasUnpublishedChanges: true };
  const { controller, ports } = editor(DraftAutosave.empty(changed), changed);
  await controller.discard(changed, async () => ({ kind: "stale" }));
  controller.edit('{"old":1}');
  const wait = Promise.withResolvers<void>();
  const reload = vi.fn();
  ports.persist.mockReturnValueOnce(wait.promise);
  const pending = controller.reloadAfterDiscard(reload);
  controller.edit('{"new":1}');
  wait.resolve();
  expect(await pending).toBe(false);
  expect(reload).not.toHaveBeenCalled();
  expect(await controller.reloadAfterDiscard(reload)).toBe(true);
  expect(reload).toHaveBeenCalledOnce();
  await controller.close();
});

it("resumes a deferred local save after the server rejects discard", async () => {
  const changed = { ...base, activeNumber: 1, hasUnpublishedChanges: true };
  const { controller, ports } = editor(DraftAutosave.empty(changed), changed);
  const response = Promise.withResolvers<WriteResult>();
  const send = vi.fn(() => response.promise);
  const reset = controller.discard(changed, send);
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  controller.edit('{"new":true}');
  await controller.flush();
  ports.send.mockResolvedValue({
    kind: "saved",
    head: { ...changed, jsonData: '{"new":true}' },
  });
  response.resolve({ kind: "rejected", message: "Reset refused" });
  await reset;
  await vi.waitFor(() => expect(controller.isSaved).toBe(true));
  expect(ports.send.mock.calls[0][0].jsonData).toBe('{"new":true}');
});

it("shows offline after a connectivity change during discard without clearing local work", async () => {
  const changed = { ...base, activeNumber: 1, hasUnpublishedChanges: true };
  const { controller, ports, status } = editor(
    DraftAutosave.empty(changed),
    changed,
  );
  const response = Promise.withResolvers<WriteResult>();
  const send = vi.fn(() => response.promise);
  const reset = controller.discard(changed, send);
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  controller.edit('{"local":true}');
  ports.online.mockReturnValue(false);
  await controller.resume();
  response.reject(new Error("offline"));
  await reset;
  expect(status()).toBe("offline");
  expect(controller.localDocument).toContain("local");
  expect(ports.send).not.toHaveBeenCalled();
  await controller.close();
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
  const { controller, ports, stored } = editor();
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
});

it("does not discard the local queue or mark it saved until a failed storage choice is retried", async () => {
  const { controller, ports, status } = editor();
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
  await expect(controller.resolve(false)).rejects.toThrow("quota");
  await controller.resume();
  expect(status()).toBe("conflict");
  expect(controller.localDocument).toBe('{"mine":1}');
  expect(ports.load).not.toHaveBeenCalled();
  await controller.resolve(false);
  expect(ports.load).toHaveBeenCalledWith(winner.jsonData);
  expect(controller.isSaved).toBe(true);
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

it("recovers from a one-time local persistence failure while refreshing a newer published head", async () => {
  const { controller, ports, status } = editor();
  const head = {
    ...base,
    version: "9007199254740999",
    jsonData: '{"peer":2}',
    activeNumber: 2,
  };
  ports.persist.mockRejectedValueOnce(new Error("quota"));
  await expect(controller.refreshPublishedHead(head)).rejects.toThrow("quota");
  expect(status()).toBe("error");
  const newest = {
    ...head,
    version: "9007199254741001",
    jsonData: '{"peer":3}',
  };
  const durable = Promise.withResolvers<void>();
  ports.persist.mockImplementationOnce(async () => durable.promise);
  const refreshing = controller.refreshPublishedHead(newest);
  expect(status()).toBe("error");
  expect(ports.load).not.toHaveBeenCalled();
  durable.resolve();
  await refreshing;
  expect(status()).toBe("saved");
  expect(ports.load).toHaveBeenCalledExactlyOnceWith(
    newest.jsonData,
    "refresh",
  );
  expect(controller.savedHead).toEqual(newest);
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

it("does not persist an older peer head behind a newer refresh", async () => {
  const { controller, ports } = editor();
  const durable = Promise.withResolvers<void>();
  ports.persist.mockImplementationOnce(() => durable.promise);
  const newer = {
    ...base,
    version: "9007199254741002",
    jsonData: '{"newer":true}',
  };
  const older = {
    ...base,
    version: "9007199254741001",
    jsonData: '{"older":true}',
  };
  const first = controller.refreshPublishedHead(newer);
  await vi.waitFor(() => expect(ports.persist).toHaveBeenCalledOnce());
  const second = controller.refreshPublishedHead(older);
  durable.resolve();
  await Promise.all([first, second]);
  expect(controller.savedHead).toEqual(newer);
  expect(ports.persist.mock.calls.map(([queue]) => queue.base)).toEqual([
    newer,
  ]);
});

it("retains typing during a refresh write while updating the live badge in memory and storage", async () => {
  const { controller, ports, stored } = editor();
  const durable = Promise.withResolvers<void>();
  ports.persist.mockImplementationOnce(() => durable.promise);
  const refresh = controller.refreshPublishedHead({
    ...base,
    activeNumber: 4,
    version: "9007199254741002",
  });
  await vi.waitFor(() => expect(ports.persist).toHaveBeenCalledOnce());
  controller.edit('{"typed":"during refresh"}');
  durable.resolve();
  await refresh;
  expect(controller.localDocument).toBe('{"typed":"during refresh"}');
  expect(stored().edits.at(-1)?.jsonData).toBe(controller.localDocument);
  expect(stored().base).toMatchObject({
    version: base.version,
    activeNumber: 4,
  });
  expect(controller.savedHead).toEqual(stored().base);
  await controller.refreshPublishedHead({
    ...base,
    activeNumber: 3,
    version: "9007199254741001",
  });
  expect(stored().base.activeNumber).toBe(4);
  expect(stored().observedVersion).toBe("9007199254741002");
  expect(controller.localDocument).toBe('{"typed":"during refresh"}');
  await controller.close();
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
