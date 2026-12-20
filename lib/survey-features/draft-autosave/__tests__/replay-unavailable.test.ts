import { expect, it, vi } from "vitest";
import fixture from "@/packages/survey-journal/__tests__/fixtures/title-and-rename.json";
import { base, editor } from "./draft-editor-fixture";

vi.mock("@endatix/survey-journal/replay", () => {
  throw new Error("ChunkLoadError: Loading chunk failed.");
});

it("keeps the queue and asks for a retry when the replay chunk cannot load", async () => {
  // Arrange
  const { controller, ports, stored } = editor();

  // Act
  controller.edit(JSON.stringify(fixture.terminal), fixture.records);
  await controller.flush();

  // Assert
  expect(ports.change.mock.lastCall?.[0]).toMatchObject({
    status: "error",
    message:
      "Could not load the draft checker. Check your connection and retry.",
  });
  expect(controller.editingPaused).toBe(false);
  expect(stored().recovery).toBeUndefined();
  expect(stored().edits).toHaveLength(1);
  expect(ports.send).not.toHaveBeenCalled();
  expect(stored().base).toEqual(base);
});
