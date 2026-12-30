// @vitest-environment jsdom
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { webcrypto } from "node:crypto";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type {
  DraftView,
  DraftWrite,
} from "@/lib/survey-features/draft-autosave/controller";
import type { LocalEdit } from "@/lib/survey-features/draft-autosave/journal-batch";
import {
  earlierSave,
  forgetUnsavedForTests,
  openAutosave,
} from "../open-autosave";
import { leavingSaves } from "../../leaving-saves";
import { saveDraftAction, type DraftSaveReply } from "../save-draft.action";

const replay = vi.hoisted(() => ({ isLoaded: false }));
vi.mock("@endatix/survey-journal/replay", () => {
  replay.isLoaded = true;
  return { verifiedCheckpoints: () => [] };
});
vi.mock("../save-draft.action", () => ({ saveDraftAction: vi.fn() }));

const head = {
  version: "3",
  contentHash: "h",
  jsonData: "{}",
  recordsSinceSnapshot: 0,
  hasUnpublishedChanges: false,
  baselineToken: "live",
};
const change = vi.fn<(view: DraftView) => void>();
const open = () =>
  openAutosave({ formId: "42", scope: "s" }, head, { change, load: vi.fn() });

beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
});

it("loads what a first save needs as it opens, before a Hub update can remove it", async () => {
  // Act
  const autosave = open();

  // Assert
  await vi.waitFor(() => expect(replay.isLoaded).toBe(true));
  await autosave.stop();
});

it("asks before the tab closes also in a browser that only knows `returnValue`", async () => {
  // Arrange
  vi.mocked(saveDraftAction).mockRejectedValue(new Error("reset"));
  const autosave = open();
  autosave.controller.edit('{"title":"Edited"}');
  await autosave.stop();
  onTestFinished(forgetUnsavedForTests);
  const event = new Event("beforeunload", { cancelable: true });
  const setReturnValue = vi.fn();
  Object.defineProperty(event, "returnValue", { set: setReturnValue });

  // Act
  window.dispatchEvent(event);

  // Assert
  expect(event.defaultPrevented).toBe(true);
  expect(setReturnValue).toHaveBeenCalledWith("");
});

it("lets the next designer wait until the device has edits back that were not shown", async () => {
  // Arrange
  const { promise, resolve } = Promise.withResolvers<void>();
  const tab = {
    setAside: [],
    texts: [],
    keepText: vi.fn(async () => ({
      id: "own",
      text: "",
      reason: "error" as const,
      at: 1,
    })),
    clearText: vi.fn(async () => {}),
    adoptText: vi.fn(async () => true),
    discardText: vi.fn(async () => {}),
    releaseText: vi.fn(async () => {}),
    keep: vi.fn(async () => {}),
    clear: vi.fn(async () => {}),
    survived: vi.fn(),
    release: vi.fn(() => promise),
  };
  const { version, contentHash } = head;
  const left = {
    survey: '{"title":"Mine"}',
    editedAt: 1,
    base: { version, contentHash },
    isMoved: false,
  };
  const bindings = { change, load: vi.fn() };
  const owner = { formId: "42", scope: "s" };
  const autosave = openAutosave(owner, head, bindings, { tab, left });

  // Act
  const stopped = autosave.stop();
  await vi.waitFor(() => expect(tab.release).toHaveBeenCalledOnce());

  // Assert
  expect(earlierSave("s")).toBeDefined();
  resolve();
  expect(await stopped).toBe(false);
  expect(earlierSave("s")).toBeUndefined();
  expect(tab.release).toHaveBeenCalledWith({ hasCrashed: false });
  expect(saveDraftAction).not.toHaveBeenCalled();
});

describe("a save that hangs", () => {
  const LIMIT_MS = 60_000;
  const survey = (title: string) => JSON.stringify({ title });
  const letPass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  /** An answer that arrives between two retries counts from the next one on. */
  const nextRetry = () => letPass(LIMIT_MS);

  /**
   * Next's queue of server actions: one runs at a time, and its arguments are read when its turn comes.
   * A navigation in the Hub lets the next one run although the running one has not ended.
   */
  function queueActions() {
    const sent: DraftWrite[] = [];
    const answers: ((reply: DraftSaveReply, isQueueBusy: boolean) => void)[] =
      [];
    const queue: (() => void)[] = [];
    let isRunning = false;
    const next = () => {
      const run = queue.shift();
      isRunning = !!run;
      run?.();
    };
    vi.mocked(saveDraftAction).mockImplementation(
      (_, request) =>
        new Promise((resolve) => {
          queue.push(() => {
            sent.push({ ...request });
            answers.push((reply, isQueueBusy) => {
              resolve(reply);
              if (!isQueueBusy) next();
            });
          });
          if (!isRunning) next();
        }),
    );
    return {
      titles: () => sent.map(({ jsonData }) => JSON.parse(jsonData).title),
      sent,
      waiting: () => queue.length,
      navigate: next,
      /** The server takes the save at this place in the order they were sent. The queue may still be busy with a navigation. */
      async save(index: number, { isQueueBusy = false } = {}) {
        const { version, jsonData } = sent[index];
        const taken = { ...head, version: `${Number(version) + 1}`, jsonData };
        answers[index]({ kind: "saved", head: taken }, isQueueBusy);
        await letPass(0);
      },
    };
  }

  /** The first save hangs until the designer says so, and the retries begin. */
  async function hang(records: LocalEdit["records"] = []) {
    const actions = queueActions();
    const { controller, stop } = open();
    controller.edit(survey("First"), records);
    await letPass(2_000);
    await vi.waitFor(() => expect(actions.sent).toHaveLength(1));
    await letPass(LIMIT_MS);
    expect(actions.titles()).toEqual(["First"]);
    return { actions, controller, stop };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    onTestFinished(() => {
      forgetUnsavedForTests();
      vi.useRealTimers();
    });
  });

  it("has one retry waiting behind it, and then saves the latest edit at once", async () => {
    // Arrange
    const { actions, controller } = await hang();
    controller.edit(survey("Latest"));

    // Act
    await letPass(10 * LIMIT_MS);
    const waiting = actions.waiting();
    await actions.save(0);
    await nextRetry();
    await actions.save(1);
    await actions.save(2);

    // Assert
    expect(waiting).toBe(1);
    expect(actions.titles()).toEqual(["First", "First", "Latest"]);
    expect(actions.sent.map(({ version }) => version)).toEqual(["3", "3", "4"]);
    expect(controller.isSaved).toBe(true);
    expect(controller.savedHead.jsonData).toBe(survey("Latest"));
  });

  it("repeats exactly the save that has no answer, its journal included", async () => {
    // Arrange
    const record = { seq: 1, op: "set" } as never;
    const { actions } = await hang([record]);
    await letPass(LIMIT_MS);

    // Act
    await actions.save(0);

    // Assert
    expect(actions.sent[0].batch?.records).toEqual([record]);
    expect(actions.sent[0].baselineToken).toBe("live");
    expect(actions.sent[1]).toEqual(actions.sent[0]);
  });

  it("joins the waiting retry when the author retries by hand", async () => {
    // Arrange
    const { actions, controller } = await hang();
    await letPass(LIMIT_MS + 8_000);
    expect(change.mock.lastCall![0].status).toBe("offline");
    expect(actions.waiting()).toBe(1);

    // Act
    const isSaved = controller.saveSoFar();
    await letPass(1_000);
    const waiting = actions.waiting();
    await actions.save(0);

    // Assert
    expect(waiting).toBe(1);
    expect(await isSaved).toBe(true);
  });

  it("sends the latest edit, not the saved one, when its turn comes after the hanging save got through", async () => {
    // Arrange
    const { actions, controller } = await hang();
    controller.edit(survey("Latest"));
    await letPass(2 * LIMIT_MS);

    // Act
    await actions.save(0, { isQueueBusy: true });
    actions.navigate();
    await actions.save(1);

    // Assert
    expect(actions.titles()).toEqual(["First", "Latest"]);
    expect(actions.sent[1].version).toBe("4");
    expect(controller.isSaved).toBe(true);
  });

  it("lets another retry wait once the first one is sent, as after leaving the designer", async () => {
    // Arrange
    const { actions, controller, stop } = await hang();
    await letPass(2 * LIMIT_MS);
    void stop();
    actions.navigate();
    expect(actions.titles()).toEqual(["First", "First"]);

    // Act
    await letPass(4 * LIMIT_MS);
    const waiting = actions.waiting();
    actions.navigate();
    const titles = actions.titles();
    await actions.save(2);
    await nextRetry();

    // Assert
    expect(waiting).toBe(1);
    expect(titles).toEqual(["First", "First", "First"]);
    expect(controller.isSaved).toBe(true);
  });
});

it("says a save is leaving as soon as its designer closes, until the save is answered", async () => {
  // Arrange
  const { promise, resolve } = Promise.withResolvers<DraftSaveReply>();
  vi.mocked(saveDraftAction).mockReturnValue(promise);
  const autosave = open();
  autosave.controller.edit('{"title":"Edited"}');
  onTestFinished(forgetUnsavedForTests);

  // Act
  const stopped = autosave.stop();
  const leaving = leavingSaves();

  // Assert
  expect(leaving).toBeDefined();
  resolve({
    kind: "saved",
    head: { ...head, version: "4", jsonData: '{"title":"Edited"}' },
  });
  await stopped;
  await leaving;
  expect(leavingSaves()).toBeUndefined();
});

describe("a leaving save that got no answer", () => {
  const stored: DraftSaveReply = {
    kind: "saved",
    head: { ...head, version: "4", jsonData: '{"title":"Edited"}' },
  };

  /** Leaves the designer as its save fails, and tells whether pages may be read again. */
  async function leaveUnsaved(error: Error = new TypeError("lost")) {
    vi.mocked(saveDraftAction).mockRejectedValueOnce(error);
    const autosave = open();
    autosave.controller.edit('{"title":"Edited"}');
    onTestFinished(forgetUnsavedForTests);
    await expect(autosave.stop()).resolves.toBe(true);
    const read = vi.fn();
    void (leavingSaves() ?? Promise.resolve()).then(read);
    // The answer can come after the designer has stopped; let it, and what waits for it, run.
    await new Promise((resolve) => setTimeout(resolve));
    return read;
  }

  it("holds reading pages after the Hub was updated, as reading one loads the Hub again", async () => {
    const read = await leaveUnsaved(new UnrecognizedActionError("not found"));

    expect(read).not.toHaveBeenCalled();
  });

  it("holds reading pages again until a retry is answered", async () => {
    // Arrange
    const read = await leaveUnsaved();
    expect(read).not.toHaveBeenCalled();
    vi.mocked(saveDraftAction).mockResolvedValue(stored);

    // Act
    window.dispatchEvent(new Event("online"));

    // Assert
    await vi.waitFor(() => expect(read).toHaveBeenCalled());
    expect(leavingSaves()).toBeUndefined();
  });

  it("holds no page back once another designer takes it over", async () => {
    // Arrange
    const read = await leaveUnsaved();

    // Act
    earlierSave("s")?.reopen({ change, load: vi.fn() });

    // Assert
    await vi.waitFor(() => expect(read).toHaveBeenCalled());
    expect(leavingSaves()).toBeUndefined();
  });
});
