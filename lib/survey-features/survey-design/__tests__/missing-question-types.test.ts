import { beforeEach, describe, expect, it } from "vitest";
import { SurveyModel } from "survey-core";
import type { SurveyCreatorModel } from "survey-creator-core";
import {
  missingQuestionTypes,
  setCustomQuestionsUnavailable,
} from "../missing-question-types";

const errorsOf = (json: object) =>
  new SurveyModel(structuredClone(json)).jsonErrors;

describe("missingQuestionTypes", () => {
  let creator: SurveyCreatorModel;
  beforeEach(() => {
    creator = {} as SurveyCreatorModel;
  });

  it("names none after the custom questions loaded", () => {
    // Arrange
    const survey = { elements: [{ type: "first-missing", name: "a" }] };

    // Act
    const types = missingQuestionTypes(creator, errorsOf(survey));

    // Assert
    expect(types).toEqual([]);
  });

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

    setCustomQuestionsUnavailable(creator, true);

    // Act
    const types = missingQuestionTypes(creator, errorsOf(survey));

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

    setCustomQuestionsUnavailable(creator, true);

    // Act
    const types = missingQuestionTypes(creator, errorsOf(survey));

    // Assert
    expect(types).toEqual([]);
  });

  it("leaves another designer as it was", () => {
    // Arrange
    const survey = { elements: [{ type: "first-missing", name: "a" }] };
    setCustomQuestionsUnavailable({} as SurveyCreatorModel, true);

    // Act
    const types = missingQuestionTypes(creator, errorsOf(survey));

    // Assert
    expect(types).toEqual([]);
  });
});
