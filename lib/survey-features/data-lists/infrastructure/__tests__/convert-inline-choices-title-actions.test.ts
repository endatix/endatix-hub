import { SurveyModel } from "survey-core";
import { SurveyCreatorModel } from "survey-creator-core";
import { describe, expect, it, vi } from "vitest";
import { bindConvertInlineChoicesTitleActions } from "../convert-inline-choices-title-actions";

vi.mock("../convert-inline-choices-client", () => ({
  runConvertInlineChoicesToDataList: vi.fn(),
}));

describe("bindConvertInlineChoicesTitleActions", () => {
  it.each([
    [false, ["endatix-convert-inline-choices-to-datalist"]],
    [true, []],
  ])("with a read-only Creator %s, offers %j", (readOnly, expected) => {
    // Arrange
    const creator = new SurveyCreatorModel({ readOnly });
    const survey = new SurveyModel({
      elements: [{ type: "dropdown", name: "q", choices: ["a", "b"] }],
    });
    const options = {
      property: { name: "choices" },
      element: survey.getQuestionByName("q"),
      titleActions: [] as { id: string }[],
    };
    bindConvertInlineChoicesTitleActions(creator);

    // Act
    creator.onPropertyEditorUpdateTitleActions.fire(creator, options as never);

    // Assert
    expect(options.titleActions.map(({ id }) => id)).toEqual(expected);
  });
});
