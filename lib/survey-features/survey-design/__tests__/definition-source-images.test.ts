// @vitest-environment jsdom
import { SurveyCreatorModel } from "survey-creator-core";
import { afterEach, describe, expect, it } from "vitest";
import { definitionSource } from "../definition-source";
import { showSurvey } from "../ui";

/** The most one save may send, in characters. */
const SIZE_LIMIT = 20_000_000;

const creators: SurveyCreatorModel[] = [];
afterEach(() => {
  for (const creator of creators.splice(0)) creator.dispose();
});

/** Whether a title change counts as an image edit, which keeps the stored source on save. */
function keepsSource(oldValue: string, newValue: string) {
  const creator = new SurveyCreatorModel();
  creators.push(creator);
  showSurvey(creator, { elements: [{ type: "text", name: "q" }] });
  creator.onModified.fire(creator, {
    type: "PROPERTY_CHANGED",
    name: "title",
    oldValue,
    newValue,
  });
  return definitionSource(creator)!.wholeSurvey() !== undefined;
}

const image = (rest: string) => `<img src="https://example.invalid/a.png" ${rest}>`;

describe("image edits in rich text", () => {
  it.each([
    ["a width", image('width="10"'), image('width="20"')],
    ["a width after a less-than sign in an attribute", image('alt="a < b" width="10"'), image('alt="a < b" width="20"')],
    ["a second image", image('width="10"'), image('width="10"') + image('width="10"')],
    ["a tag in capitals", "<IMG width=1>", "<IMG width=2>"],
    ["a very large image", image(`alt="${"a".repeat(SIZE_LIMIT)}" width="10"`), image('width="20"')],
  ])("sees a change of %s", (_name, before, after) => {
    // Act & Assert
    expect(keepsSource(before, after)).toBe(true);
  });

  it.each([
    ["only the text around an image", `a ${image('width="10"')}`, `b ${image('width="10"')}`],
    ["an unfinished tag", "<img width=1", "<img width=2"],
    ["another tag", "<imgx width=1>", "<imgx width=2>"],
  ])("ignores a change of %s", (_name, before, after) => {
    // Act & Assert
    expect(keepsSource(before, after)).toBe(false);
  });

  it("reads repeated tag openings quickly", () => {
    // Arrange
    const opening = "<img ";
    const text = opening.repeat(SIZE_LIMIT / opening.length);
    const started = performance.now();

    // Act
    const kept = keepsSource("", text);

    // Assert
    expect(kept).toBe(false);
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});
