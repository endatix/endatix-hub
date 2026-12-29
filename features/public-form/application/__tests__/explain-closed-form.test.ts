import { describe, expect, it, vi } from "vitest";
import type { EndatixApi } from "@/lib/endatix-api";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { explainClosedForm } from "../explain-closed-form";

const NOT_FOUND = ApiResult.httpStatusError<string>(404, "Form not found");
const EXPIRED = ApiResult.validationError<string>(
  "Expired",
  "submission_token_invalid",
);
const CLOSED = ApiResult.httpStatusError(
  403,
  "It is not taking responses at the moment.",
  "form_unavailable",
  { statusCode: 403, problemTitle: "This survey is closed" },
);

function apiAnswering(access: ApiResult<unknown>) {
  const getPublicFormAccess = vi.fn().mockResolvedValue(access);
  const api = { forms: { getPublicFormAccess } } as unknown as EndatixApi;
  return { api, getPublicFormAccess };
}

describe("explainClosedForm", () => {
  it.each([
    ["not found", NOT_FOUND],
    ["an expired response", EXPIRED],
  ])("says that the form is closed after %s", async (_, first) => {
    // Arrange
    const { api } = apiAnswering(CLOSED);

    // Act
    const answer = await explainClosedForm(api, { formId: "7" }, first);

    // Assert
    expect(ApiResult.isError(answer) && answer.error).toMatchObject({
      message:
        "This survey is closed. It is not taking responses at the moment.",
      errorCode: "form_unavailable",
    });
  });

  it("asks without an expired link token, which the access check refuses too", async () => {
    // Arrange
    const { api, getPublicFormAccess } = apiAnswering(CLOSED);
    const call = { formId: "7", token: "1.1.s.signature" };
    const expired = ApiResult.validationError<string>(
      "Expired",
      "token_expired",
    );

    // Act
    const answer = await explainClosedForm(api, call, expired);

    // Assert
    expect(ApiResult.isError(answer) && answer.error.errorCode).toBe(
      "form_unavailable",
    );
    expect(getPublicFormAccess).toHaveBeenCalledWith("7", {});
  });

  it.each([
    ["the access check finds no form either", NOT_FOUND],
    ["the form can be opened", ApiResult.success({})],
  ])("keeps the first answer when %s", async (_, access) => {
    // Arrange
    const { api } = apiAnswering(access);

    // Act
    const answer = await explainClosedForm(api, { formId: "7" }, NOT_FOUND);

    // Assert
    expect(answer).toBe(NOT_FOUND);
  });

  it.each([
    ["a saved response", ApiResult.success("saved")],
    ["another failure", ApiResult.validationError<string>("Bad data")],
  ])("asks nothing after %s", async (_, first) => {
    // Arrange
    const { api, getPublicFormAccess } = apiAnswering(CLOSED);

    // Act
    const answer = await explainClosedForm(api, { formId: "7" }, first);

    // Assert
    expect(answer).toBe(first);
    expect(getPublicFormAccess).not.toHaveBeenCalled();
  });
});
