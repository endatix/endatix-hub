// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { forgetUnsavedForTests, openAutosave } from "../open-autosave";
import { saveDraftAction } from "../save-draft.action";

const replay = vi.hoisted(() => ({ isLoaded: false }));
vi.mock("@endatix/survey-journal/replay", () => {
  replay.isLoaded = true;
  return { verifiedCheckpoints: vi.fn() };
});
vi.mock("../save-draft.action", () => ({ saveDraftAction: vi.fn() }));

const head = {
  version: "3",
  contentHash: "h",
  jsonData: "{}",
  recordsSinceSnapshot: 0,
  hasUnpublishedChanges: false,
};
const open = () =>
  openAutosave({ formId: "42", scope: "s" }, head, {
    change: vi.fn(),
    load: vi.fn(),
  });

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
