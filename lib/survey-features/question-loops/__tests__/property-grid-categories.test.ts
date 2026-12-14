import { Model, PanelModel } from "survey-core";
import { PropertyGridModel } from "survey-creator-core";
import { beforeAll, describe, expect, it } from "vitest";
import { PANEL_QUESTION_TYPE } from "../constants";
import { registerQuestionLoopsGlobals } from "../infrastructure/registry";

/**
 * Survey Creator 3.2.3 moved Dynamic Panel entry settings into a new Entries
 * category. This pins where the question-loop properties sit beside it.
 */
function panelNames(grid: PropertyGridModel): string[] {
  return (grid.survey.getAllPanels() as PanelModel[]).map((panel) => panel.name);
}

function visibleProperties(grid: PropertyGridModel, panelName: string): string[] {
  const panel = grid.survey.getPanelByName(panelName);
  return panel
    ? panel.questions.filter((question) => question.isVisible).map((question) => question.name)
    : [];
}

describe("question-loop properties in Creator's property grid (Survey Creator 3.2.3 Entries category)", () => {
  beforeAll(() => {
    registerQuestionLoopsGlobals();
  });

  it("keeps the loop properties in their own category, right after Entries", () => {
    // Arrange
    const survey = new Model({
      elements: [
        { type: PANEL_QUESTION_TYPE, name: "p", templateElements: [{ type: "text", name: "t" }] },
      ],
    });

    // Act
    const grid = new PropertyGridModel(survey.getAllQuestions()[0]);

    // Assert
    const names = panelNames(grid);
    expect(names.indexOf("questionLoops")).toBe(names.indexOf("entries") + 1);
    expect(visibleProperties(grid, "entries")).toContain("panelCount");
    expect(visibleProperties(grid, "questionLoops")).toEqual(["loopSource"]);
  });
});
