import { SurveyModel } from "survey-core";
import { beforeAll, describe, expect, it } from "vitest";
import { registerAnyAnsweredGlobals } from "../infrastructure/registry";

/**
 * SurveyJS 3.2.4 keeps a Dynamic Matrix's empty rows in its value as `{}`, so
 * a matrix nobody touched saves `[{}, {}, {}]` instead of no value
 * (survey-library#12151). These tests pin what anyAnswered reads from it.
 */
const MATRIX_NAME = "items";

function untouchedMatrixSurvey() {
  return new SurveyModel({
    elements: [
      {
        type: "matrixdynamic",
        name: MATRIX_NAME,
        rowCount: 3,
        columns: [{ name: "label", cellType: "text" }],
      },
    ],
  });
}

describe("an untouched Dynamic Matrix (SurveyJS 3.2.4 keeps empty rows as {})", () => {
  beforeAll(() => {
    registerAnyAnsweredGlobals();
  });

  it("is stored as one {} per row", () => {
    // Act
    const survey = untouchedMatrixSurvey();

    // Assert
    expect(survey.data).toEqual({ [MATRIX_NAME]: [{}, {}, {}] });
  });

  it("still reads as unanswered, for the question and for anyAnswered", () => {
    // Arrange
    const survey = untouchedMatrixSurvey();
    const matrix = survey.getQuestionByName(MATRIX_NAME);

    // Act
    const answered = survey.runCondition(`anyAnswered({${MATRIX_NAME}})`);

    // Assert
    expect(survey.data[MATRIX_NAME]).toHaveLength(3);
    expect(matrix.isEmpty()).toBe(true);
    expect(answered).toBe(false);
  });
});
