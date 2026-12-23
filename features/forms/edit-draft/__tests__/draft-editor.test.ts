import { describe, expect, it } from "vitest";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { lastEditor, otherEditor, savedBy } from "../draft-editor";

const NOW = Date.parse("2026-12-23T10:00:00Z");
const draft = (fields: Partial<FormDraft> = {}): FormDraft => ({
  version: "8",
  contentHash: "a",
  jsonData: "{}",
  recordsSinceSnapshot: 0,
  hasUnpublishedChanges: true,
  lastModifiedAt: "2026-12-23T09:58:30Z",
  lastModifiedBy: { kind: "user", userId: "7" },
  lastModifiedByName: "Ada Lovelace",
  ...fields,
});
const other = (fields?: Partial<FormDraft>, me: string | undefined = "1") =>
  otherEditor(lastEditor(draft(fields), NOW), me);

describe("otherEditor", () => {
  it("names someone else who saved the draft in the last two minutes", () => {
    // Act & Assert
    expect(other()).toBe("Ada Lovelace");
    expect(other({ lastModifiedAt: "2026-12-23T09:58:01Z" })).toBeTruthy();
  });

  it.each([
    ["they stopped", { lastModifiedAt: "2026-12-23T09:58:00Z" }],
    ["nobody saved it yet", { lastModifiedAt: null }],
    ["the system saved it", { lastModifiedBy: { kind: "system" } }],
    ["it names nobody", { lastModifiedBy: null }],
    ["it was me", { lastModifiedBy: { kind: "user", userId: "1" } }],
  ])("names nobody when %s", (_, fields) => {
    // Act & Assert
    expect(other(fields)).toBeUndefined();
  });

  it("says Someone without a name", () => {
    // Act & Assert
    expect(other({ lastModifiedByName: undefined })).toBe("Someone");
    expect(
      other({ lastModifiedBy: { kind: "user" }, lastModifiedByName: null }),
    ).toBe("Someone");
  });

  it("does not take a person without a local account for someone else", () => {
    // Arrange
    const editor = lastEditor(draft({ lastModifiedBy: { kind: "user" } }), NOW);

    // Act & Assert
    expect(otherEditor(editor, undefined)).toBeUndefined();
    expect(savedBy(editor, undefined)).toBe("unknown");
  });
});
