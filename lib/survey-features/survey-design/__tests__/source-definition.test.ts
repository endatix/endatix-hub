import { describe, expect, it } from "vitest";
import { sourceWithEdits, sourceWithKnownEdits, withAllUnknown } from "../source-definition";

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

describe("sourceWithKnownEdits", () => {
  const unknown = { type: "mysteryWidget", name: "m" };
  const survey = (first: object, second: object[], third: object[]) => ({
    pages: [
      { name: "1", elements: [first] },
      { name: "2", elements: second },
      { name: "3", elements: third },
    ],
  });
  const source = survey(
    text("a", { hint: "kept" }),
    [text("q", { hint: "kept" }), unknown],
    [text("z"), unknown],
  );
  const baseline = survey(text("a"), [text("q")], [text("z")]);

  it("drops only the unknown items beside the edit, and keeps every other value", () => {
    // Arrange
    const edited = survey(text("a"), [text("q", { title: "New" })], [text("z")]);

    // Act
    const result = sourceWithKnownEdits(source, baseline, edited);

    // Assert
    expect(result).toEqual(
      survey(
        text("a", { hint: "kept" }),
        [text("q", { hint: "kept", title: "New" })],
        [text("z"), unknown],
      ),
    );
  });

  it.each([
    ["one page", (...elements: object[]) => ({ pages: [{ name: "page1", elements }] })],
    ["a new page too", (...elements: object[]) => ({ pages: [{ name: "page1", elements }, { name: "page2", elements: [text("n")] }] })],
  ])("does the same for a survey without pages, edited to %s", (_, edited) => {
    // Arrange
    const source = { elements: [text("a", { hint: "kept" }), unknown] };
    const baseline = { pages: [{ name: "page1", elements: [text("a")] }] };

    // Act
    const result = sourceWithKnownEdits(source, baseline, edited(text("a", { title: "New" })));

    // Assert
    expect(JSON.stringify(result)).toContain('"hint":"kept","title":"New"');
    expect(JSON.stringify(result)).not.toContain("mysteryWidget");
  });

  it("still refuses items it cannot tell apart", () => {
    // Arrange
    const validators = (...items: object[]) => ({ validators: items });

    // Act & Assert
    expect(() =>
      sourceWithKnownEdits(
        validators({ type: "a", x: 1 }, { type: "a", x: 2 }),
        validators({ type: "a" }),
        validators({ type: "a", text: "New" }),
      ),
    ).toThrow();
  });
});

describe("an item whose edit cannot be matched to the source", () => {
  const list = (item: object) => ({ elements: [item] });
  const edit = (item: object, more?: object) =>
    sourceWithEdits(
      list({ ...item, ...more, state: "old name" }),
      list({ ...item, state: "as read" }),
      list({ ...item, state: "edited" }),
    );

  it("is taken from the canvas when it is a question", () => {
    // Arrange
    const question = { type: "text", name: "q" };

    // Act
    const merged = edit(question);

    // Assert
    expect(merged).toEqual(list({ ...question, state: "edited" }));
  });

  it("is refused when it would lose something unknown inside it, and nothing may be lost", () => {
    // Arrange
    const question = { type: "text", name: "q" };
    const validators = [{ type: "mysteryRule" }];
    const from = (more: object) => list({ ...question, ...more });

    // Act
    const merge = () =>
      sourceWithEdits(
        from({ validators, state: "old name" }),
        from({ state: "as read" }),
        from({ state: "edited" }),
        withAllUnknown,
      );

    // Assert
    expect(merge).toThrow();
  });

  it("is refused when it is a panel, whose unknown questions the canvas does not show", () => {
    // Arrange
    const panel = { type: "panel", name: "o" };

    // Act
    const merge = () => edit(panel, { elements: [{ type: "mystery" }] });

    // Assert
    expect(merge).toThrow();
  });
});
