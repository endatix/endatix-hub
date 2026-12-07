import { Model, settings } from "survey-core";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { registerAnyAnsweredGlobals } from "../infrastructure/registry";

/**
 * SurveyJS 3.2.2 turned on `settings.calculatedValueTrackDependencies`: a
 * calculated value reruns only when a variable its expression names changes.
 * A function call whose arguments are all constants still reruns on every
 * change. One with a variable argument is skipped unless that variable
 * changed, so a Hub function that reads other questions goes stale.
 */
const DEFAULT_TRACK_DEPENDENCIES = settings.calculatedValueTrackDependencies;

function surveyWith(expression: string) {
  return new Model({
    elements: [
      { type: "text", name: "prefix" },
      { type: "text", name: "qA_1" },
      { type: "text", name: "qA_2" },
    ],
    calculatedValues: [{ name: "answered", expression }],
  });
}

describe("calculated values with Hub functions (SurveyJS 3.2.2 calculatedValueTrackDependencies)", () => {
  beforeAll(() => {
    registerAnyAnsweredGlobals();
  });

  afterEach(() => {
    settings.calculatedValueTrackDependencies = DEFAULT_TRACK_DEPENDENCIES;
  });

  it("tracks dependencies by default", () => {
    expect(DEFAULT_TRACK_DEPENDENCIES).toBe(true);
  });

  it("recomputes anyAnswered({a}, {b}) when one of its arguments is answered", () => {
    // Arrange
    const survey = surveyWith("anyAnswered({qA_1}, {qA_2})");

    // Act
    survey.setValue("qA_2", "yes");

    // Assert
    expect(survey.getVariable("answered")).toBe(true);
  });

  it.each([
    ["on its own", "anyAnsweredByPrefix('qA_')"],
    // A variable elsewhere in the expression gives SurveyJS a dependency to track.
    ["beside a variable", "{prefix} empty and anyAnsweredByPrefix('qA_')"],
  ])(
    "recomputes anyAnsweredByPrefix with a constant prefix %s when a matching question is answered",
    (_case, expression) => {
      // Arrange
      const survey = surveyWith(expression);

      // Act
      survey.setValue("qA_1", "yes");

      // Assert
      expect(survey.getVariable("answered")).toBe(true);
    },
  );

  it("leaves anyAnsweredByPrefix with a variable prefix stale when a matching question is answered (known gap)", () => {
    // Arrange
    const survey = surveyWith("anyAnsweredByPrefix({prefix})");
    survey.setValue("prefix", "qA_");

    // Act
    survey.setValue("qA_1", "yes");

    // Assert
    expect(survey.getVariable("answered")).toBe(false);
    expect(survey.runCondition("anyAnsweredByPrefix({prefix})")).toBe(true);
  });

  it("recomputes anyAnsweredByPrefix with a variable prefix once tracking is off", () => {
    // Arrange
    settings.calculatedValueTrackDependencies = false;
    const survey = surveyWith("anyAnsweredByPrefix({prefix})");
    survey.setValue("prefix", "qA_");

    // Act
    survey.setValue("qA_1", "yes");

    // Assert
    expect(survey.getVariable("answered")).toBe(true);
  });
});
