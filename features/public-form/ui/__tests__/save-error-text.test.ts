import { Model } from "survey-core";
import { describe, expect, it } from "vitest";
import { ApiErrorType } from "@/lib/endatix-api/shared/api-result";
import { ERROR_CODE } from "@/lib/endatix-api/shared/error-codes";
import { saveErrorText, SUBMIT_FAILURE_MESSAGE } from "../save-completion";

const survey = new Model({});

describe("saveErrorText", () => {
  it("adds that the answers are kept when the form closed", () => {
    // Act
    const text = saveErrorText(survey, {
      type: ApiErrorType.ForbiddenError,
      errorCode: ERROR_CODE.FORM_UNAVAILABLE,
      message: "This survey is closed.",
    });

    // Assert
    expect(text).toBe(
      "This survey is closed. Your answers are still on this page. Try again when the survey is open.",
    );
  });

  it.each([
    ["Too many requests.", "Too many requests."],
    [undefined, SUBMIT_FAILURE_MESSAGE],
  ])("shows any other failure (%s) as it is", (message, expected) => {
    // Act
    const text = saveErrorText(survey, {
      type: ApiErrorType.ServerError,
      message: message as string,
    });

    // Assert
    expect(text).toBe(expected);
  });
});
