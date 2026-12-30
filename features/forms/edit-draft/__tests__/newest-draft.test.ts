import { describe, expect, it } from "vitest";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { newestDraft, rememberDraft } from "../newest-draft";

const draft = (version: string, fields?: Partial<FormDraft>): FormDraft => ({
  version,
  contentHash: "h",
  jsonData: "{}",
  recordsSinceSnapshot: 0,
  hasUnpublishedChanges: true,
  ...fields,
});

describe("the draft this tab remembers", () => {
  it.each([
    ["it was published", "3", { hasUnpublishedChanges: false }],
    ["the live form changed under it", "0", { contentHash: "live" }],
  ])(
    "gives way to the same version read later, when %s",
    (scope, version, fields) => {
      // Arrange
      const later = draft(version, fields);
      rememberDraft(scope, draft(version));

      // Act & Assert
      expect(newestDraft(scope, later)).toBe(later);
      rememberDraft(scope, later);
      expect(newestDraft(scope, draft("0"))).toEqual(
        version === "0" ? draft("0") : later,
      );
    },
  );

  it("replaces a page from before the version that is live now", () => {
    // Arrange
    const published = draft("0", { activeNumber: 2 });

    // Act
    rememberDraft("published", published);

    // Assert
    const page = draft("0", { activeNumber: 1 });
    expect(newestDraft("published", page)).toBe(published);
  });

  it("is never replaced by an older one", () => {
    // Arrange
    const newest = draft("10");
    rememberDraft("older", newest);

    // Act
    rememberDraft("older", draft("9"));

    // Assert
    expect(newestDraft("older", draft("9"))).toBe(newest);
  });

  it("is forgotten after five other forms", () => {
    // Arrange
    rememberDraft("first", draft("10"));

    // Act
    for (let i = 0; i < 5; i++) rememberDraft(`other-${i}`, draft("1"));

    // Assert
    const page = draft("9");
    expect(newestDraft("first", page)).toBe(page);
  });
});
