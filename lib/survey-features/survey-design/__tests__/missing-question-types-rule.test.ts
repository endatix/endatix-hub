import type { SurveyCreatorModel } from "survey-creator-core";
import { describe, expect, it } from "vitest";
import {
  missingQuestionTypesOf,
  recordCustomQuestionsLoad,
} from "../missing-question-types";

// The rule: while the custom questions are not loaded, the missing types of a survey are
// exactly the names it uses as a question type, or as a column type of a matrix of
// questions, that SurveyJS does not know. The generator collects them as it builds.

const UNKNOWN = ["custom-a", "custom-b", "custom-c"];

function generator(seed: number) {
  let state = seed;
  const pick = <T>(values: readonly T[]): T => {
    state = (state * 48271) % 2147483647;
    return values[state % values.length];
  };
  const missing = new Set<string>();
  let names = 0;
  const name = () => `q${++names}`;
  const columnType = () => {
    const type = pick([undefined, "default", "text", "boolean", ...UNKNOWN]);
    if (type && UNKNOWN.includes(type)) missing.add(type);
    return type;
  };
  const leaf = () => {
    const type = pick(["text", "boolean", ...UNKNOWN]);
    if (UNKNOWN.includes(type)) missing.add(type);
    return { type, name: name() };
  };
  const matrixOfQuestions = () => ({
    type: pick(["matrixdynamic", "matrixdropdown"]),
    name: name(),
    cellType: columnType(),
    rows: ["r1"],
    columns: [
      { name: "a", cellType: columnType() },
      { name: "cellType", cellType: columnType() },
    ],
  });
  const element = (depth: number): object => {
    const kinds = ["leaf", "matrix", "single", "data"];
    if (depth < 2) kinds.push("panel", "dynamic");
    const inner = () => [element(depth + 1), element(depth + 1)];
    switch (pick(kinds)) {
      case "matrix":
        return matrixOfQuestions();
      case "single":
        return {
          type: "matrix",
          name: name(),
          cellType: pick(["radio", "checkbox"]),
          rows: ["r1"],
          columns: ["a"],
        };
      case "data":
        return {
          type: "text",
          name: name(),
          defaultValue: [{ cellType: "custom-a", type: "custom-b" }],
        };
      case "panel":
        return { type: "panel", name: name(), elements: inner() };
      case "dynamic":
        return {
          type: "paneldynamic",
          name: name(),
          templateElements: inner(),
        };
      default:
        return leaf();
    }
  };
  return () => {
    missing.clear();
    const elements = [element(0), element(0), element(0)];
    return { survey: { elements }, expected: [...missing].sort() };
  };
}

describe("missing types of a generated survey", () => {
  it.each([1, 7919, 104729])(
    "follows the rule for seed %i",
    (seed) => {
      // Arrange
      const creator = {} as SurveyCreatorModel;
      recordCustomQuestionsLoad(creator, null);
      const next = generator(seed);
      const cases = Array.from({ length: 200 }, next);

      // Act
      const broken = cases.filter(
        ({ survey, expected }) =>
          JSON.stringify(missingQuestionTypesOf(creator, survey).sort()) !==
          JSON.stringify(expected),
      );

      // Assert
      expect(broken.slice(0, 1)).toEqual([]);
    },
    30_000,
  );
});
