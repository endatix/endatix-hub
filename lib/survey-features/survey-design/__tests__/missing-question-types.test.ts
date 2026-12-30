import { describe, expect, it } from "vitest";
import { missingQuestionTypes } from "../missing-question-types";

describe("missingQuestionTypes", () => {
  it("names unknown questions, in a panel and in a dynamic panel too", () => {
    // Arrange
    const survey = {
      pages: [
        {
          name: "p",
          elements: [
            { type: "first-missing", name: "a" },
            {
              type: "panel",
              name: "panel",
              elements: [{ type: "second-missing", name: "b" }],
            },
            {
              type: "paneldynamic",
              name: "dynamic",
              templateElements: [{ type: "third-missing", name: "c" }],
            },
          ],
        },
      ],
    };

    // Act
    const types = missingQuestionTypes(survey);

    // Assert
    expect(types).toEqual(["first-missing", "second-missing", "third-missing"]);
  });

  it("does not count an unknown validator, which leaves its question on the canvas", () => {
    // Arrange
    const survey = {
      elements: [
        { type: "text", name: "q", validators: [{ type: "mysteryRule" }] },
      ],
    };

    // Act
    const types = missingQuestionTypes(survey);

    // Assert
    expect(types).toEqual([]);
  });
});
