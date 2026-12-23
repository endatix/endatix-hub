// @vitest-environment jsdom
import { SurveyCreatorModel } from "survey-creator-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SURVEY_CREATOR_BUILT_IN_TAB } from "@/lib/survey-js";
import { questionLinks } from "../question-link";

const creators: SurveyCreatorModel[] = [];
afterEach(() => {
  for (const creator of creators.splice(0)) creator.dispose();
});

const text = (name: string) => ({ type: "text", name });
function open(...elements: object[]) {
  const creator = new SurveyCreatorModel({ showJSONEditorTab: true });
  creators.push(creator);
  creator.JSON = { pages: [{ name: "p", elements }] };
  return creator;
}
const on = "/pages/name:p/elements/name:";

describe("the link to a question", () => {
  it.each([
    ["on a page", `${on}city`, [text("city")]],
    [
      "in a panel",
      `${on}o/elements/name:city`,
      [{ type: "panel", name: "o", elements: [text("city")] }],
    ],
  ])("opens the designer tab on a question %s", (_, address, elements) => {
    // Arrange
    const creator = open(...elements);
    creator.activeTab = SURVEY_CREATOR_BUILT_IN_TAB.json;
    const focus = vi.spyOn(creator, "focusElement");

    // Act
    questionLinks(creator)(address)!();

    // Assert
    const question = creator.survey.getQuestionByName("city");
    expect(creator.activeTab).toBe(SURVEY_CREATOR_BUILT_IN_TAB.designer);
    expect(creator.selectedElement).toBe(question);
    expect(focus).toHaveBeenLastCalledWith(question, true);
  });

  it("reads an escaped name", () => {
    // Arrange
    const creator = open(text("a/b~c"));

    // Act
    const link = questionLinks(creator)(`${on}a~1b~0c`);

    // Assert
    expect(link).toBeTruthy();
  });

  it.each([
    ["is of a dynamic panel", `${on}d/templateElements/name:city`],
    ["is not there", `${on}gone`],
    ["has its name twice", `${on}twice`],
    ["has no name", "/pages/name:p/elements/index:0"],
  ])("is not offered for a question that %s", (_, address) => {
    // Arrange
    const creator = open(text("city"), text("twice"), text("twice"), {
      type: "paneldynamic",
      name: "d",
      templateElements: [text("city")],
    });

    // Act
    const link = questionLinks(creator)(address);

    // Assert
    expect(link).toBeUndefined();
  });
});
