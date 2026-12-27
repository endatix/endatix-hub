// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { expect, it, vi } from "vitest";
import { openAutosave } from "../open-autosave";

const replay = vi.hoisted(() => ({ isLoaded: false }));
vi.mock("@endatix/survey-journal/replay", () => {
  replay.isLoaded = true;
  return { verifiedCheckpoints: vi.fn() };
});
vi.mock("../save-draft.action", () => ({ saveDraftAction: vi.fn() }));

it("loads what a first save needs as it opens, before a Hub update can remove it", async () => {
  // Arrange
  vi.stubGlobal("crypto", webcrypto);
  const head = {
    version: "3",
    contentHash: "h",
    jsonData: "{}",
    recordsSinceSnapshot: 0,
    hasUnpublishedChanges: false,
  };

  // Act
  const autosave = openAutosave({ formId: "42", scope: "s" }, head, {
    change: vi.fn(),
    load: vi.fn(),
  });

  // Assert
  await vi.waitFor(() => expect(replay.isLoaded).toBe(true));
  await autosave.stop();
});
