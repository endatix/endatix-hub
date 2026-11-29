import { expect, it } from "vitest";
import { changesLabel, menuReasons } from "../publication-status";
import { matchesComparison } from "../../../publish-form/status-observation";

it("uses the compared change count rather than queued edits", () => {
  // Act & Assert
  expect(changesLabel({activeNumber: 2, hasUnpublishedChanges: true}, 1)).toBe("1 unpublished change since v2");
});

it("rejects a comparison of another live version even when publish did not change the draft ETag", () => {
  // Arrange
  const head = {version:"7", activeNumber:2};
  const diff = {publishedNumber:3, eTag:'"7"', changes:[]};
  // Act & Assert
  expect(matchesComparison(head, diff)).toBe(false);
});

it.each([
  ["offline", "Reconnect to discard"],
  ["saving", "Wait until the draft is saved"],
  ["conflict", "Resolve the conflicting save first"],
] as const)("explains why a draft cannot be discarded while %s", (status, expected) => {
  // Act & Assert
  expect(menuReasons({activeNumber: 2, hasUnpublishedChanges: true}, status).discard).toBe(expected);
});

it("distinguishes a first publication from an unchanged live version", () => {
  // Act & Assert
  expect(menuReasons({activeNumber: null, hasUnpublishedChanges: true}, "saved")).toEqual({
    view: "Nothing published to compare with", discard: "Nothing published to go back to",
  });
  expect(menuReasons({activeNumber: 4, hasUnpublishedChanges: false}, "saved")).toEqual({
    view: "No changes since v4", discard: "No changes since v4",
  });
});
