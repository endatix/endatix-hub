import { describe, expect, it } from "vitest";
import { formatMetadataForEditing, metadataToSave } from "../folder-metadata";

describe("formatMetadataForEditing", () => {
  it("pretty-prints JSON with a 2-space indent", () => {
    expect(formatMetadataForEditing('{"tags":["pilot","q4"],"team":"Research"}')).toBe(
      '{\n  "tags": [\n    "pilot",\n    "q4"\n  ],\n  "team": "Research"\n}',
    );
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
