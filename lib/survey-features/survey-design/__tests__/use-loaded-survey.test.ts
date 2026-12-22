// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { SurveyCreatorModel } from "survey-creator-core";
import { describe, expect, it } from "vitest";
import { SURVEY_CREATOR_BUILT_IN_TAB } from "@/lib/survey-js";
import { definitionSource } from "../definition-source";
import { useLoadedSurvey, type LoadedSurvey } from "../ui/use-loaded-survey";

const survey = (title: string) => ({
  title,
  pages: [{ name: "p", elements: [{ type: "text", name: "q" }] }],
});

function open(loaded: LoadedSurvey) {
  const creator = new SurveyCreatorModel({ showJSONEditorTab: true });
  const view = renderHook((shown) => useLoadedSurvey(creator, shown), {
    initialProps: loaded,
  });
  return { creator, ...view };
}

describe("useLoadedSurvey", () => {
  it("keeps edits when the page renders again with the same loaded survey", () => {
    // Arrange
    const loaded = { json: survey("Opened") };
    const { creator, rerender } = open(loaded);
    creator.survey.title = "Edited";

    // Act
    rerender(loaded);

    // Assert
    expect(creator.survey.title).toBe("Edited");
  });

  it("loads a survey again when it equals the one that was opened or saved", () => {
    // Arrange
    const { creator, rerender } = open({ json: survey("Opened") });
    definitionSource(creator)!.prepare(creator.JSON).acknowledge();
    creator.survey.title = "Edited";

    // Act
    rerender({ json: survey("Opened") });

    // Assert
    expect(creator.survey.title).toBe("Opened");
  });

  it.each([
    ["untouched", undefined],
    ["edited", JSON.stringify(survey("Typed"))],
    ["broken", "{ not json"],
  ])("replaces the survey while the JSON tab holds %s text", (_, typed) => {
    // Arrange
    const { creator, rerender } = open({ json: survey("Opened") });
    creator.activeTab = SURVEY_CREATOR_BUILT_IN_TAB.json;
    const plugin = creator.getPlugin(
      SURVEY_CREATOR_BUILT_IN_TAB.json,
    ) as unknown as {
      model: { text: string };
    };
    if (typed) plugin.model.text = typed;

    // Act
    rerender({ json: survey("Theirs") });

    // Assert
    expect(creator.activeTab).toBe(SURVEY_CREATOR_BUILT_IN_TAB.designer);
    expect(creator.JSON).toEqual(survey("Theirs"));
    expect(definitionSource(creator)!.prepare(creator.JSON).payload).toEqual(
      survey("Theirs"),
    );
  });

  it("shows a survey that has errors itself in place of the JSON tab's text", () => {
    // Arrange: two questions with one name are an error the JSON tab does not close on.
    const question = { type: "text", name: "q" };
    const json = { pages: [{ name: "p", elements: [question, question] }] };
    const { creator, rerender } = open({ json: survey("Opened") });
    creator.activeTab = SURVEY_CREATOR_BUILT_IN_TAB.json;

    // Act
    rerender({ json });

    // Assert
    expect(creator.activeTab).toBe(SURVEY_CREATOR_BUILT_IN_TAB.designer);
    expect(creator.survey.title).not.toBe("Opened");
    expect(creator.survey.getAllQuestions()).toHaveLength(2);
  });

  it("gives the Creator its own copy", () => {
    // Arrange
    const json = survey("Opened");
    const { creator } = open({ json });

    // Act
    creator.survey.title = "Edited";

    // Assert
    expect(json).toEqual(survey("Opened"));
  });
});
