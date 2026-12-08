import { describe, expect, it } from "vitest";
import { formatMetadataForEditing, metadataToSave } from "../folder-metadata";

describe("formatMetadataForEditing", () => {
  it("pretty-prints JSON with a 2-space indent", () => {
    expect(formatMetadataForEditing('{"tags":["pilot","q4"],"team":"Research"}')).toBe(
      '{\n  "tags": [\n    "pilot",\n    "q4"\n  ],\n  "team": "Research"\n}',
    );
  });

  it("keeps the stored text when formatting would round a number", () => {
    // Arrange
    const stored = '{"id":9007199254740993,"team":"A"}';

    // Act
    const formatted = formatMetadataForEditing(stored);

    // Assert
    expect(formatted).toBe(stored);
  });

  it("keeps text that is not valid JSON as it is", () => {
    expect(formatMetadataForEditing('{"tags": [')).toBe('{"tags": [');
  });

  it("keeps empty metadata empty", () => {
    expect(formatMetadataForEditing(null)).toBe("");
    expect(formatMetadataForEditing("   ")).toBe("   ");
  });
});

describe("metadataToSave", () => {
  const original = '{"tags":["pilot","q4"],"team":"Research"}';

  it("saves the original text when only the formatting changed", () => {
    expect(metadataToSave(formatMetadataForEditing(original), original)).toBe(original);
  });

  it("saves an edit to a number that JavaScript would round to the same value", () => {
    // Arrange
    const stored = '{"id":9007199254740992}';
    const edited = '{"id":9007199254740993}';

    // Act
    const saved = metadataToSave(edited, stored);

    // Assert
    expect(saved).toBe(edited);
  });

  it("keeps a large integer exact when another property is edited", () => {
    // Arrange
    const stored = '{"id":9007199254740993,"team":"A"}';
    const edited = formatMetadataForEditing(stored).replace('"A"', '"B"');

    // Act
    const saved = metadataToSave(edited, stored);

    // Assert
    expect(saved).toContain("9007199254740993");
    expect(saved).toContain('"B"');
  });

  it("sees a change to spaces inside a string that holds an escaped quote", () => {
    // Arrange
    const stored = '{"note":"5\\" tall"}';
    const edited = '{"note":"5\\"  tall"}';

    // Act
    const saved = metadataToSave(edited, stored);

    // Assert
    expect(saved).toBe(edited);
  });

  it("saves the edited text when the value changed", () => {
    const edited = '{\n  "team": "Ops"\n}';
    expect(metadataToSave(edited, original)).toBe(edited);
  });

  it("saves null for empty metadata", () => {
    expect(metadataToSave("  \n", original)).toBeNull();
  });

  it("saves the trimmed text when there was no original", () => {
    expect(metadataToSave('  {"a": 1}\n', null)).toBe('{"a": 1}');
  });
});
