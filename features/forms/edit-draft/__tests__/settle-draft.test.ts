import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { settleDraft } from "../settle-draft";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it.each([
  ["everything was sent", false],
  ["some edits are still on this device", true],
])("waits for the save, then says whether %s", async (_, hasLocalWork) => {
  // Act & Assert
  const flush = vi.fn(async () => {});
  expect(await settleDraft({ flush, hasLocalWork })).toBe(hasLocalWork);
  expect(flush).toHaveBeenCalledOnce();
});

it("stops waiting for a server that does not answer", async () => {
  // Arrange
  const settled = settleDraft({
    flush: () => new Promise(() => {}),
    hasLocalWork: true,
  });

  // Act
  await vi.advanceTimersByTimeAsync(5000);

  // Assert
  expect(await settled).toBe(true);
});
