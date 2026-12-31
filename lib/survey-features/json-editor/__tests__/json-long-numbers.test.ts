// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { Action } from "survey-core";
import { SurveyCreatorModel } from "survey-creator-core";
import { HubTextareaJsonEditorModel } from "../hub-json-editor-models";

const LONG = `{
  "title": "Order",
  "pages": [{ "name": "p", "elements": [
    { "type": "text", "name": "id", "defaultValue": 9007199254740993 }
  ] }]
}`;

function editorWith(text: string) {
  const model = new HubTextareaJsonEditorModel(new SurveyCreatorModel());
  model.text = text;
  return model;
}

const actionsOf = (model: HubTextareaJsonEditorModel): Action[] =>
  model.errorList.actions[0].data.actions.actions;

const longNumbersListed = (model: HubTextareaJsonEditorModel) =>
  model.errorList.actions.filter((action) =>
    /too long/.test(action.title ?? ""),
  ).length;

describe("a long number typed in the JSON tab", () => {
  it("blocks the text and says on which line and what it would become", () => {
    // Arrange
    const model = editorWith(LONG);

    // Act & Assert
    expect(model.allowingDeactivate()).toBe(false);
    expect(model.errorList.actions.map((action) => action.title)).toEqual([
      "Line: 4. This number is too long for a browser and would become 9007199254740992. Put it in quotes to keep it.",
    ]);
  });

  it("offers Put in quotes, which keeps every digit", () => {
    // Arrange
    const model = editorWith(LONG);
    const quote = actionsOf(model).find((action) => action.id === "fix")!;

    // Act
    expect([quote.title, quote.showTitle]).toEqual(["Put in quotes", true]);
    quote.action!(quote);

    // Assert
    expect(model.text).toContain('"defaultValue": "9007199254740993"');
    expect(model.allowingDeactivate()).toBe(true);
    expect(model.errorList.actions).toHaveLength(0);
  });

  it("lists the next long number once a listed one is quoted", () => {
    // Arrange
    const model = editorWith(`{ "a": [${"9007199254740993,".repeat(101)}1] }`);
    expect(longNumbersListed(model)).toBe(100);
    const quote = actionsOf(model).find((action) => action.id === "fix")!;

    // Act
    quote.action!(quote);

    // Assert
    expect(longNumbersListed(model)).toBe(100);
    expect(model.allowingDeactivate()).toBe(false);
  });

  it("leaves a text with numbers the browser keeps alone", () => {
    // Act & Assert
    const model = editorWith(LONG.replace("9007199254740993", "12"));

    expect(model.allowingDeactivate()).toBe(true);
    expect(model.errorList.actions).toHaveLength(0);
  });

  it("leaves a text that does not parse to the parser's error", () => {
    // Act & Assert
    const model = editorWith('{ "a": 9007199254740993,, }');

    expect(model.allowingDeactivate()).toBeUndefined();
    expect(model.errorList.actions).toHaveLength(1);
  });
});
