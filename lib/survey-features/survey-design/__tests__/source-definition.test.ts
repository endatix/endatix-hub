import { describe, expect, it } from "vitest";
import { sourceWithEdits } from "../source-definition";

const page = (elements: object[]) => ({ pages: [{ name: "p", elements }] });
const text = (name: string, extra: object = {}) => ({ type: "text", name, ...extra });

describe("sourceWithEdits", () => {
  it("drops a deleted item's source-only values when another item is added", () => {
    // Arrange
    const source = page([text("a", { title: { default: "x" } }), text("b")]);
    const baseline = page([text("a", { title: "x" }), text("b")]);
    const edited = page([text("b"), text("c")]);

    // Act
    const result = sourceWithEdits(source, baseline, edited);

    // Assert
    expect(result).toEqual(page([text("b"), text("c")]));
  });

  it("gives a deleted item's source-only values to no added item", () => {
    // Arrange
    const source = page([text("gone", { custom: 1 })]);
    const baseline = page([text("gone")]);
    const edited = page([text("added")]);

    // Act
    const result = sourceWithEdits(source, baseline, edited);

    // Assert
    expect(result).toEqual(page([text("added")]));
  });

  it("saves a renamed item as a new item, dropping its source-only values", () => {
    // Arrange
    const source = page([text("a", { title: { default: "x" } })]);
    const baseline = page([text("a", { title: "x" })]);
    const edited = page([text("renamed", { title: "x" })]);

    // Act
    const result = sourceWithEdits(source, baseline, edited);

    // Assert
    expect(result).toEqual(page([text("renamed", { title: "x" })]));
  });

  it("edits a choice that SurveyJS collapsed to its value", () => {
    // Arrange
    const radio = (choices: unknown[]) => page([{ type: "radiogroup", name: "r", choices }]);
    const source = radio([{ value: "a", text: { default: "a" } }, { value: "b" }]);
    const baseline = radio(["a", "b"]);
    const edited = radio([{ value: "a", text: "Apple" }, "b"]);

    // Act
    const result = sourceWithEdits(source, baseline, edited);

    // Assert
    expect(result).toEqual(radio([{ value: "a", text: "Apple" }, { value: "b" }]));
  });

  it("drops a collapsed choice's text when the editor removes it", () => {
    // Arrange
    const radio = (choices: unknown[]) => page([{ type: "radiogroup", name: "r", choices }]);
    const source = radio([{ value: "a", text: { default: "Apple" }, custom: 1 }]);
    const baseline = radio([{ value: "a", text: "Apple" }]);
    const edited = radio(["a"]);

    // Act
    const result = sourceWithEdits(source, baseline, edited);

    // Assert
    expect(result).toEqual(radio([{ value: "a", custom: 1 }]));
  });

  it("treats a bare choice added after deleting another as new, not a rename", () => {
    // Arrange
    const radio = (choices: unknown[]) => page([{ type: "radiogroup", name: "r", choices }]);
    const source = radio([{ value: "a", text: { default: "a" } }]);

    // Act
    const result = sourceWithEdits(source, radio(["a"]), radio(["item3"]));

    // Assert
    expect(result).toEqual(radio(["item3"]));
  });

  it.each([
    ["deleted and another added", [{ type: "regex", regex: "x" }, { type: "email" }], [{ type: "regex", regex: "x", custom: 2 }, { type: "email" }]],
    ["deleted", [{ type: "regex", regex: "x" }], [{ type: "regex", regex: "x", custom: 2 }]],
  ])("saves a keyless validator list when one validator is %s, keeping the untouched one's source", (_, edited, expected) => {
    // Arrange
    const validated = (validators: object[]) => page([text("q", { validators })]);
    const source = validated([{ type: "numeric", minValue: 1, custom: 1 }, { type: "regex", regex: "x", custom: 2 }]);
    const baseline = validated([{ type: "numeric", minValue: 1 }, { type: "regex", regex: "x" }]);

    // Act
    const result = sourceWithEdits(source, baseline, validated(edited));

    // Assert
    expect(result).toEqual(validated(expected));
  });
});
