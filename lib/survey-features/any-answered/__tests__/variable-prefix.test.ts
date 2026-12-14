import { FunctionFactory, Model } from "survey-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { alwaysRerunFunction } from "../infrastructure/always-rerun";
import { registerAnyAnsweredGlobals } from "../infrastructure/registry";

const PREFIX_EXPRESSION = "anyAnsweredByPrefix({prefix})";
const COUNTED_RERUN = "testCountedRerun";
const COUNTED_SKIPPED = "testCountedSkipped";

function surveyWith(expression: string) {
  return new Model({
    elements: [
      { type: "text", name: "prefix" },
      { type: "text", name: "qA_1" },
      { type: "text", name: "other" },
      { type: "expression", name: "result", expression },
      { type: "text", name: "follow_up", visibleIf: expression },
    ],
    calculatedValues: [{ name: "answered", expression }],
  });
}

function resultsOf(survey: Model) {
  return {
    calculatedValue: survey.getVariable("answered"),
    expressionQuestion: survey.getValue("result"),
    visibleIf: survey.getQuestionByName("follow_up").isVisible,
  };
}

const allTrue = {
  calculatedValue: true,
  expressionQuestion: true,
  visibleIf: true,
};
const allFalse = {
  calculatedValue: false,
  expressionQuestion: false,
  visibleIf: false,
};

describe("anyAnsweredByPrefix with a variable prefix", () => {
  beforeAll(() => {
    registerAnyAnsweredGlobals();
  });

  it("updates a calculated value, an expression question and a visibleIf when a matching question is answered", () => {
    // Arrange
    const survey = surveyWith(PREFIX_EXPRESSION);
    survey.setValue("prefix", "qA_");

    // Act
    survey.setValue("qA_1", "yes");

    // Assert
    expect(resultsOf(survey)).toEqual(allTrue);
  });

  it("turns back to false when the matching answer is cleared", () => {
    // Arrange
    const survey = surveyWith(PREFIX_EXPRESSION);
    survey.setValue("prefix", "qA_");
    survey.setValue("qA_1", "yes");

    // Act
    survey.clearValue("qA_1");

    // Assert
    expect(resultsOf(survey)).toEqual(allFalse);
  });

  it.each([
    ["inside iif", "iif({other} empty, anyAnsweredByPrefix({prefix}), false)"],
    [
      "beside another variable",
      "{other} empty and anyAnsweredByPrefix({prefix})",
    ],
  ])("updates when the call is nested %s", (_case, expression) => {
    // Arrange
    const survey = surveyWith(expression);
    survey.setValue("prefix", "qA_");

    // Act
    survey.setValue("qA_1", "yes");

    // Assert
    expect(resultsOf(survey)).toEqual(allTrue);
  });

  it("fires a setvalue trigger when a matching question is answered", () => {
    // Arrange
    const survey = new Model({
      elements: [
        { type: "text", name: "prefix" },
        { type: "text", name: "qA_1" },
        { type: "text", name: "flag" },
      ],
      triggers: [
        {
          type: "setvalue",
          expression: PREFIX_EXPRESSION,
          setToName: "flag",
          setValue: "on",
        },
      ],
    });
    survey.setValue("prefix", "qA_");

    // Act
    survey.setValue("qA_1", "yes");

    // Assert
    expect(survey.getValue("flag")).toBe("on");
  });
});

describe("alwaysRerunFunction", () => {
  const runs = { [COUNTED_RERUN]: 0, [COUNTED_SKIPPED]: 0 };

  beforeAll(() => {
    // A constant result: a rerun changes no value, so the conditions pass does not loop.
    FunctionFactory.Instance.register(COUNTED_RERUN, () => {
      runs[COUNTED_RERUN]++;
      return true;
    });
    FunctionFactory.Instance.register(COUNTED_SKIPPED, () => {
      runs[COUNTED_SKIPPED]++;
      return true;
    });
    alwaysRerunFunction(COUNTED_RERUN);
  });

  afterAll(() => {
    FunctionFactory.Instance.unregister(COUNTED_RERUN);
    FunctionFactory.Instance.unregister(COUNTED_SKIPPED);
  });

  it("reruns a marked function once per value change and leaves other functions skipped", () => {
    // Arrange
    const survey = new Model({
      elements: [
        { type: "text", name: "prefix" },
        { type: "text", name: "other" },
      ],
      calculatedValues: [
        { name: "rerun", expression: `${COUNTED_RERUN}({prefix})` },
        { name: "skipped", expression: `${COUNTED_SKIPPED}({prefix})` },
      ],
    });
    const before = { ...runs };

    // Act
    survey.setValue("other", "a");
    survey.setValue("other", "b");

    // Assert
    expect(runs[COUNTED_RERUN] - before[COUNTED_RERUN]).toBe(2);
    expect(runs[COUNTED_SKIPPED] - before[COUNTED_SKIPPED]).toBe(0);
  });

  it("leaves survey-core untouched when it no longer has the skip check it patches", () => {
    // Arrange
    const prototype = {};

    // Act
    const marked = alwaysRerunFunction(COUNTED_RERUN, prototype);

    // Assert
    expect(marked).toBe(false);
    expect(prototype).toEqual({});
  });
});
