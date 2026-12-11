import { describe, expect, it } from "vitest";
import { surveyLocalization, SurveyModel } from "survey-core";
import "survey-core/i18n/german";
import { completePageTitle } from "../respondent-strings";

describe("completePageTitle", () => {
  it("titles a single-language German form in German", () => {
    const survey = new SurveyModel({
      locale: "de",
      pages: [{ elements: [{ type: "text", name: "q1", title: "Name" }] }],
    });
    const german = surveyLocalization.getString("savingDataError", "de");

    const title = completePageTitle(survey, "savingDataError");

    expect(german).not.toBe(
      surveyLocalization.getString("savingDataError", "en"),
    );
    expect(title.de).toBe(`<h3>${german}</h3>`);
  });
});
