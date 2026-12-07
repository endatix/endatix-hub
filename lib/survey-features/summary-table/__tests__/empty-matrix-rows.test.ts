import { QuestionMatrixDynamicModel, SurveyModel } from "survey-core";
import { afterEach, describe, expect, it } from "vitest";
import { registerLoopAwareSummaryTable } from "../register-loop-aware-summary-table";

/**
 * SurveyJS 3.2.4 keeps a Dynamic Matrix's empty rows in its value as `{}`
 * (survey-library#12151). This pins what the one-input-per-page summary step
 * lists for such a matrix.
 */
const MATRIX_NAME = "items";

const disposers: Array<() => void> = [];

describe("empty Dynamic Matrix rows on the summary step (SurveyJS 3.2.4 keeps them as {})", () => {
  afterEach(() => {
    disposers.splice(0).forEach((dispose) => dispose());
  });

  it("lists every row on the one-input-per-page summary step, the empty ones included", () => {
    // Arrange
    const survey = new SurveyModel({
      questionsOnPageMode: "inputPerPage",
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
    disposers.push(registerLoopAwareSummaryTable(survey));
    disposers.push(() => survey.dispose());
    const matrix = survey.getQuestionByName(
      MATRIX_NAME,
    ) as QuestionMatrixDynamicModel;
    expect(matrix.singleInputQuestion?.name).toBe("label");

    // Act
    matrix.visibleRows[0].cells[0].question.value = "First";
    survey.performNext();
    survey.performNext();
    survey.performNext();

    // Assert
    expect(matrix.singleInputQuestion).toBe(matrix);
    expect(survey.data).toEqual({
      [MATRIX_NAME]: [{ label: "First" }, {}, {}],
    });
    expect(matrix.singleInputSummary?.items).toHaveLength(3);
  });
});
