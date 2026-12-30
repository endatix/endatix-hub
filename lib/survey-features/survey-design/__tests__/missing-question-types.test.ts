import { beforeEach, describe, expect, it } from "vitest";
import { SurveyModel } from "survey-core";
import type { SurveyCreatorModel } from "survey-creator-core";
import {
  missingQuestionTypes,
  missingQuestionTypesOf,
  recordCustomQuestionsLoad,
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

    recordCustomQuestionsLoad(creator, null);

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

    recordCustomQuestionsLoad(creator, null);

    // Act
    const types = missingQuestionTypes(creator, errorsOf(survey));

    // Assert
    expect(types).toEqual([]);
  });

  it("leaves another designer as it was", () => {
    // Arrange
    const survey = { elements: [{ type: "first-missing", name: "a" }] };
    recordCustomQuestionsLoad({} as SurveyCreatorModel, null);

    // Act
    const types = missingQuestionTypes(creator, errorsOf(survey));

    // Assert
    expect(types).toEqual([]);
  });

  it("names a matrix column type that is not loaded, on the column or on the matrix", () => {
    // Arrange
    const survey = {
      elements: [
        {
          type: "matrixdynamic",
          name: "m",
          cellType: "first-missing",
          columns: [
            { name: "a", cellType: "second-missing" },
            { name: "b", cellType: "text" },
            { name: "c", cellType: "default" },
          ],
        },
      ],
    };
    recordCustomQuestionsLoad(creator, null);

    // Act
    const types = missingQuestionTypesOf(creator, survey);

    // Assert
    expect(types).toEqual(["first-missing", "second-missing"]);
  });

  it("leaves alone a cellType that names no column type", () => {
    // Arrange
    const survey = {
      elements: [
        {
          type: "matrix",
          name: "single",
          cellType: "radio",
          columns: [1],
          rows: [1],
        },
        {
          type: "matrixdynamic",
          name: "m",
          columns: [{ name: "cellType", cellType: "text" }],
          defaultValue: [{ cellType: "not-a-type" }],
        },
      ],
    };
    recordCustomQuestionsLoad(creator, null);

    // Act
    const types = missingQuestionTypesOf(creator, survey);

    // Assert
    expect(types).toEqual([]);
  });

  it("reads the column types of a matrix whose type is written in another case", () => {
    // Arrange
    const survey = {
      elements: [
        {
          type: "MatrixDynamic",
          name: "m",
          columns: [{ name: "a", cellType: "not-a-type" }],
        },
      ],
    };
    const creator = {} as SurveyCreatorModel;
    recordCustomQuestionsLoad(creator, null);

    // Act
    const types = missingQuestionTypesOf(creator, survey);

    // Assert
    expect(types).toEqual(["not-a-type"]);
  });
});
