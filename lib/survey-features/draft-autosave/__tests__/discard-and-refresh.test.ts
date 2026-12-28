// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { DraftAutosave, type WriteResult } from "../controller";
import { base, editor } from "./draft-editor-fixture";

const liveTargetToken = "c".repeat(64);

it("resets only the confirmed draft and reopens the live document without recovery", async () => {
  const changed = {
    ...base,
    activeNumber: 2,
    hasUnpublishedChanges: true,
    liveTargetToken,
  };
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

const unpublished = {
  ...base,
  activeNumber: 2,
  hasUnpublishedChanges: true,
  liveTargetToken,
};
const reset = {
  ...unpublished,
  version: "9007199254740999",
  contentHash: "live",
  jsonData: '{"title":"Live"}',
  hasUnpublishedChanges: false,
};

it("discards nothing until a save without an answer got through, and then sends that edit no more", async () => {
  // Arrange
  const { controller, ports, status } = editor(
    DraftAutosave.empty(unpublished),
    unpublished,
  );
  const discard = vi.fn(async () => ({ kind: "saved" as const, head: reset }));
  const answer = Promise.withResolvers<WriteResult>();
  ports.send.mockReturnValueOnce(answer.promise);
  controller.edit('{"title":"Edit"}');
  const saving = controller.flush();
  await vi.waitFor(() => expect(ports.send).toHaveBeenCalledOnce());
  const during = await controller.discard(unpublished, discard);
  answer.resolve({ kind: "offline", message: "No answer." });
  await saving;
  const after = await controller.discard(unpublished, discard);
  const saved = {
    ...unpublished,
    version: "9007199254740994",
    contentHash: "edit",
    jsonData: '{"title":"Edit"}',
  };
  ports.send.mockResolvedValueOnce({ kind: "saved", head: saved });
  await controller.resume();

  // Act
  const result = await controller.discard(saved, discard);
  await controller.resume();

  // Assert
  expect([during.kind, after.kind, result.kind]).toEqual([
    "error",
    "error",
    "saved",
  ]);
  expect(discard).toHaveBeenCalledOnce();
  expect(ports.send).toHaveBeenCalledTimes(2);
  expect(controller.localDocument).toBe(reset.jsonData);
  expect(status()).toBe("saved");
});

it.each(["rejected", "error", "auth", "outdated"] as const)(
  "keeps an edit whose save was refused (%s), and discards nothing",
  async (kind) => {
    // Arrange
    const { controller, ports } = editor(
      DraftAutosave.empty(unpublished),
      unpublished,
    );
    const discard = vi.fn();
    ports.send.mockResolvedValue({ kind, message: "Refused." });
    controller.edit('{"title":"Edit"}');
    await controller.flush();

    // Act
    const result = await controller.discard(unpublished, discard);

    // Assert
    expect(result.kind).toBe("error");
    expect(discard).not.toHaveBeenCalled();
    expect(controller.localDocument).toBe('{"title":"Edit"}');
  },
);

it("never saves over the live form from a canvas that could not show it", async () => {
  // Arrange
  const { controller, ports, status } = editor(
    DraftAutosave.empty(unpublished),
    unpublished,
  );
  ports.load.mockImplementationOnce(() => {
    throw new Error("The canvas failed.");
  });
  const discard = async () => ({ kind: "saved" as const, head: reset });
  await expect(controller.discard(unpublished, discard)).rejects.toThrow();
  ports.send.mockResolvedValue({ kind: "stale", head: reset });

  // Act
  controller.edit('{"title":"On the old canvas"}');
  await controller.flush();

  // Assert
  expect(ports.send.mock.calls[0][0].version).toBe(unpublished.version);
  expect(status()).toBe("conflict");
  await controller.resolve(false);
  expect(ports.load).toHaveBeenLastCalledWith(reset.jsonData);
  expect(controller.localDocument).toBe(reset.jsonData);
});

it.each(["refresh", "conflict"])(
  "keeps the live form safe when the canvas still cannot show it (%s)",
  async (retry) => {
    // Arrange
    const { controller, ports, status } = editor(
      DraftAutosave.empty(unpublished),
      unpublished,
    );
    ports.load.mockImplementation(() => {
      throw new Error("The canvas failed.");
    });
    ports.send.mockResolvedValue({ kind: "stale", head: reset });
    const discard = async () => ({ kind: "saved" as const, head: reset });
    await controller.discard(unpublished, discard).catch(() => {});
    expect(ports.change.mock.lastCall?.[0].message).toMatch(
      /could not be shown/,
    );

    // Act
    if (retry === "refresh")
      await controller.refreshPublishedHead(reset).catch(() => {});
    else {
      controller.publicationConflict(reset);
      await controller.resolve(false);
      expect(status()).toBe("conflict");
      expect(controller.editingPaused).toBe(true);
      expect(ports.change.mock.lastCall?.[0].message).toMatch(
        /could not be shown/,
      );
    }

    // Assert
    expect(controller.savedHead.version).toBe(unpublished.version);
    controller.edit('{"title":"On the old canvas"}');
    await controller.flush();
    for (const [{ version }] of ports.send.mock.calls)
      expect(version).toBe(unpublished.version);
    expect(status()).toBe("conflict");
  },
);

it("asks about the same recovery again when the canvas cannot show the server's draft", async () => {
  // Arrange
  const queue = {
    ...DraftAutosave.empty(unpublished),
    edits: [{ saveNo: 1, jsonData: '{"title":"Mine"}', records: [] }],
    next: 2,
    recovery: true,
  };
  const { controller, ports, status } = editor(queue, unpublished);
  expect(status()).toBe("recovery");
  ports.load.mockImplementation(() => {
    throw new Error("The canvas failed.");
  });

  // Act
  await controller.resolve(false);

  // Assert
  expect(status()).toBe("recovery");
  expect(ports.change.mock.lastCall?.[0].message).toMatch(/could not be shown/);
  expect(controller.hasLocalWork).toBe(true);
});

it("waits for a running discard and for the save it held back", async () => {
  // Arrange
  const { controller, ports } = editor(
    DraftAutosave.empty(unpublished),
    unpublished,
  );
  const answer = Promise.withResolvers<WriteResult>();
  const discarding = controller.discard(unpublished, () => answer.promise);
  controller.edit('{"title":"Edit"}');
  await controller.flush();
  ports.send.mockResolvedValue({
    kind: "saved",
    head: { ...unpublished, jsonData: '{"title":"Edit"}' },
  });

  // Act
  const ended = controller.whenDiscarded();
  answer.resolve({ kind: "offline", message: "No answer." });
  await ended;

  // Assert
  expect(ports.send).toHaveBeenCalledOnce();
  expect(controller.isSaved).toBe(true);
  await discarding;
});

it("forgets what was drawn during and after a discard, once the author takes the live form", async () => {
  // Arrange
  const { controller, ports } = editor(
    DraftAutosave.empty(unpublished),
    unpublished,
  );
  await controller.discard(unpublished, async () => {
    controller.edit('{"title":"During"}');
    return { kind: "saved", head: reset };
  });
  controller.edit('{"title":"After"}');

  // Act
  await controller.resolve(false);

  // Assert
  expect(controller.localDocument).toBe(reset.jsonData);
  expect(ports.load).toHaveBeenLastCalledWith(reset.jsonData);
  expect(ports.send).not.toHaveBeenCalled();
  expect(controller.isSaved).toBe(true);
});

it("preserves edits arriving during discard without sending them over the reset", async () => {
  const changed = {
    ...base,
    activeNumber: 1,
    hasUnpublishedChanges: true,
    liveTargetToken,
  };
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
  const changed = {
    ...base,
    activeNumber: 1,
    hasUnpublishedChanges: true,
    liveTargetToken,
  };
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
  const changed = {
    ...base,
    activeNumber: 1,
    hasUnpublishedChanges: true,
    liveTargetToken,
  };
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
    liveTargetToken,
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
  const changed = {
    ...base,
    activeNumber: 2,
    hasUnpublishedChanges: true,
    liveTargetToken,
  };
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
  const changed = {
    ...base,
    activeNumber: 2,
    hasUnpublishedChanges: true,
    liveTargetToken,
  };
  const { controller, ports } = editor(DraftAutosave.empty(changed), changed);
  await controller.discard(changed, async () => ({ kind: "stale" }));
  controller.edit('{"old":1}');
  const wait = Promise.withResolvers<void>();
  const reload = vi.fn();
  ports.persist.mockReturnValueOnce(wait.promise);
  const pending = controller.reloadAfterDiscard(reload);
  controller.edit('{"new":1}');
  wait.resolve();
  expect(await pending).toBe("changed");
  expect(reload).not.toHaveBeenCalled();
  expect(await controller.reloadAfterDiscard(reload)).toBe("reloaded");
  expect(reload).toHaveBeenCalledOnce();
  await controller.close();
});

it("resumes a deferred local save after the server rejects discard", async () => {
  const changed = {
    ...base,
    activeNumber: 1,
    hasUnpublishedChanges: true,
    liveTargetToken,
  };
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
  const changed = {
    ...base,
    activeNumber: 1,
    hasUnpublishedChanges: true,
    liveTargetToken,
  };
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

it("shows unkept after a failed refresh write, and saved once a later refresh is stored", async () => {
  const { controller, ports, status } = editor();
  const head = {
    ...base,
    version: "9007199254740999",
    jsonData: '{"peer":2}',
    activeNumber: 2,
  };
  ports.persist.mockRejectedValueOnce(new Error("quota"));
  await expect(controller.refreshPublishedHead(head)).rejects.toThrow("quota");
  expect(status()).toBe("unkept");
  const newest = {
    ...head,
    version: "9007199254741001",
    contentHash: "peer-3",
    jsonData: '{"peer":3}',
  };
  const durable = Promise.withResolvers<void>();
  ports.persist.mockImplementationOnce(async () => durable.promise);
  const refreshing = controller.refreshPublishedHead(newest);
  expect(status()).toBe("unkept");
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

async function unreadableWinnerWithWork() {
  const changed = {
    ...base,
    activeNumber: 2,
    hasUnpublishedChanges: true,
    liveTargetToken,
  };
  const session = editor(DraftAutosave.empty(changed), changed);
  await session.controller.discard(changed, async () => ({ kind: "stale" }));
  session.controller.edit('{"title":"new work"}');
  await vi.waitFor(() =>
    expect(session.stored().edits.at(-1)?.jsonData).toBe(
      '{"title":"new work"}',
    ),
  );
  return session;
}

const UNKEPT_RELOAD =
  "Your changes can't be kept on this device. Reload anyway to read the server version, or keep editing.";

it("does not reload when recovery cannot be stored, and says what the author can do", async () => {
  const { controller, ports } = await unreadableWinnerWithWork();
  ports.persist.mockRejectedValueOnce(new Error("quota"));
  const reload = vi.fn();
  expect(await controller.reloadAfterDiscard(reload)).toBe("unkept");
  expect(reload).not.toHaveBeenCalled();
  expect(ports.change.mock.lastCall?.[0]).toMatchObject({
    status: "error",
    message: UNKEPT_RELOAD,
  });
});

it("reloads anyway when the author asks after recovery could not be stored", async () => {
  const { controller, ports } = await unreadableWinnerWithWork();
  ports.persist.mockRejectedValueOnce(new Error("quota"));
  const reload = vi.fn();
  await controller.reloadAfterDiscard(reload);
  const writes = ports.persist.mock.calls.length;
  expect(await controller.reloadAfterDiscard(reload, { anyway: true })).toBe(
    "reloaded",
  );
  expect(reload).toHaveBeenCalledOnce();
  expect(ports.persist).toHaveBeenCalledTimes(writes);
});

it("keeps the edits in memory when the author keeps editing after recovery could not be stored", async () => {
  const { controller, ports } = await unreadableWinnerWithWork();
  ports.persist.mockRejectedValueOnce(new Error("quota"));
  const reload = vi.fn();
  await controller.reloadAfterDiscard(reload);
  controller.edit('{"title":"newer work"}');
  await new Promise((done) => setTimeout(done, 0));
  expect(controller.localDocument).toBe('{"title":"newer work"}');
  expect(controller.hasLocalWork).toBe(true);
  expect(reload).not.toHaveBeenCalled();
  expect(await controller.reloadAfterDiscard(reload)).toBe("reloaded");
  expect(ports.persist.mock.lastCall?.[0].edits.at(-1)?.jsonData).toBe(
    '{"title":"newer work"}',
  );
});

it("waits for a device write queued by a discard callback that throws, then rethrows", async () => {
  const changed = {
    ...base,
    activeNumber: 1,
    hasUnpublishedChanges: true,
    liveTargetToken,
  };
  const { controller, ports } = editor(DraftAutosave.empty(changed), changed);
  const held = Promise.withResolvers<void>();
  let closing!: Promise<void>;
  const send = () => {
    ports.persist.mockReturnValueOnce(held.promise);
    controller.edit('{"late":1}');
    closing = controller.close();
    throw new Error("boom");
  };
  await expect(controller.discard(changed, send)).rejects.toThrow("boom");
  let settled = false;
  void closing.catch(() => {}).then(() => (settled = true));
  await new Promise((done) => setTimeout(done, 0));
  expect(settled).toBe(false);
  held.resolve();
  await expect(closing).rejects.toThrow("boom");
});

it("discards a draft it saved itself, which names an older live version than the draft read again", async () => {
  // Arrange
  const saved = { ...base, activeNumber: 9, hasUnpublishedChanges: true };
  const { controller } = editor(DraftAutosave.empty(saved), saved);
  const read = { ...saved, activeNumber: 5, liveTargetToken };
  const send = vi.fn(async () => ({ kind: "saved" as const, head: read }));

  // Act
  const result = await controller.discard(read, send);

  // Assert
  expect(result.kind).toBe("saved");
});

it("does not discard without a live version that the server can compare", async () => {
  // Arrange
  const saved = { ...base, activeNumber: 9, hasUnpublishedChanges: true };
  const { controller } = editor(DraftAutosave.empty(saved), saved);
  const send = vi.fn();

  // Act
  const result = await controller.discard(saved, send);

  // Assert
  expect(result.kind).toBe("error");
  expect(send).not.toHaveBeenCalled();
});

it("takes over a lower live number of the same draft, as after an earlier canary", async () => {
  // Arrange
  const saved = { ...base, activeNumber: 9, liveTargetToken };
  const { controller, ports } = editor(DraftAutosave.empty(saved), saved);
  const read = { ...saved, activeNumber: 5, liveTargetToken: "d".repeat(64) };

  // Act
  await controller.refreshPublishedHead(read);

  // Assert
  expect(controller.savedHead).toEqual(read);
  expect(ports.load).not.toHaveBeenCalled();
});

it("sees another live version by its token when its number is the same", async () => {
  // Arrange
  const saved = { ...base, activeNumber: 5, liveTargetToken };
  const { controller } = editor(DraftAutosave.empty(saved), saved);
  const read = { ...saved, liveTargetToken: "d".repeat(64) };

  // Act
  await controller.refreshPublishedHead(read);

  // Assert
  expect(controller.savedHead.liveTargetToken).toBe(read.liveTargetToken);
});

it("takes over a lower number of the very same live version", async () => {
  // Arrange
  const saved = { ...base, activeNumber: 9, liveTargetToken };
  const { controller } = editor(DraftAutosave.empty(saved), saved);

  // Act
  await controller.refreshPublishedHead({ ...saved, activeNumber: 5 });

  // Assert
  expect(controller.savedHead.activeNumber).toBe(5);
});
