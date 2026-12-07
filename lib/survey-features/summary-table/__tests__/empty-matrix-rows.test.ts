import { QuestionMatrixDynamicModel, SurveyModel } from "survey-core";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { registerAnyAnsweredGlobals } from "@/lib/survey-features/any-answered/infrastructure/registry";
import { registerLoopAwareSummaryTable } from "../register-loop-aware-summary-table";

/**
 * SurveyJS 3.2.4 keeps a Dynamic Matrix's empty rows in its value as `{}`, so
 * a matrix nobody touched saves `[{}, {}, {}]` instead of no value
 * (survey-library#12151). These tests pin what the Hub reads from it.
 */
const MATRIX_NAME = "items";

function matrixSurvey(mode?: string) {
  return new SurveyModel({
    ...(mode ? { questionsOnPageMode: mode } : {}),
    pages: [
      {
        elements: [
          {
            type: "matrixdynamic",
            name: MATRIX_NAME,
            rowCount: 3,
            columns: [{ name: "label", cellType: "text" }],
          },
        ],
      },
      { elements: [{ type: "text", name: "after" }] },
    ],
  });
}

const disposers: Array<() => void> = [];

describe("empty Dynamic Matrix rows (SurveyJS 3.2.4 keeps them as {})", () => {
  beforeAll(() => {
    registerAnyAnsweredGlobals();
  });

  afterEach(() => {
    disposers.splice(0).forEach((dispose) => dispose());
  });

  it("stores an untouched matrix as one {} per row", () => {
    // Act
    const survey = matrixSurvey();

    // Assert
    expect(survey.data).toEqual({ [MATRIX_NAME]: [{}, {}, {}] });
  });

  it("still reads an untouched matrix as unanswered, for the question and for anyAnswered", () => {
    // Arrange
    const survey = matrixSurvey();
    const matrix = survey.getQuestionByName(MATRIX_NAME);

    // Act
    const answered = survey.runCondition(`anyAnswered({${MATRIX_NAME}})`);

    // Assert
    expect(survey.data[MATRIX_NAME]).toHaveLength(3);
    expect(matrix.isEmpty()).toBe(true);
    expect(answered).toBe(false);
  });

  it("lists every row on the one-input-per-page summary step, the empty ones included", () => {
    // Arrange
    const survey = matrixSurvey("inputPerPage");
    disposers.push(registerLoopAwareSummaryTable(survey));
    const matrix = survey.getQuestionByName(
      MATRIX_NAME,
    ) as QuestionMatrixDynamicModel;

    // Act
    matrix.singleInputQuestion!.value = "First";
    survey.performNext();
    survey.performNext();
    survey.performNext();

    // Assert
    expect(matrix.singleInputQuestion).toBe(matrix);
    expect(survey.data).toEqual({
      [MATRIX_NAME]: [{ label: "First" }, {}, {}],
    });
    expect(
      matrix.singleInputSummary?.items.map((item) => item.locText.renderedHtml),
    ).toEqual(["Row 1", "Row 2", "Row 3"]);
  });
});
