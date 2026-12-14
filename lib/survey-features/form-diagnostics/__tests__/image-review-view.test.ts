import { expect, it, vi } from "vitest";
import type { ConversionSession } from "../conversion-session";
import { ImageReviewView } from "../image-review-view";

it("notifies every subscriber and unsubscribes only the one that leaves", () => {
  // Arrange
  const session = { review: () => { throw new Error("stale"); } } as unknown as ConversionSession;
  const view = new ImageReviewView(session, null);
  const first = vi.fn();
  const second = vi.fn();
  const leaveFirst = view.subscribe(first);
  view.subscribe(second);

  // Act
  view.scan();
  leaveFirst();
  view.scan();

  // Assert
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(2);
});
