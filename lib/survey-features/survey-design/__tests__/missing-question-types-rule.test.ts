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

type Pick = <T>(values: readonly T[]) => T;

interface Draw {
  pick: Pick;
  name: () => string;
  missing: Set<string>;
}

function pickFrom(seed: number): Pick {
  let state = seed;
  return (values) => {
    state = (state * 48271) % 2147483647;
    return values[state % values.length];
  };
}

function used(draw: Draw, type: string | undefined) {
  if (type && UNKNOWN.includes(type)) draw.missing.add(type);
  return type;
}

const columnType = (draw: Draw) =>
  used(draw, draw.pick([undefined, "default", "text", "boolean", ...UNKNOWN]));

const matrixOfQuestions = (draw: Draw) => ({
  // SurveyJS matches a type name in any case.
  type: draw.pick(["matrixdynamic", "matrixdropdown", "MatrixDynamic"]),
  name: draw.name(),
  cellType: columnType(draw),
  rows: ["r1"],
  columns: [
    { name: "a", cellType: columnType(draw) },
    { name: "cellType", cellType: columnType(draw) },
  ],
});

/** Shapes that name no column type: a single-choice matrix, data, and malformed input. */
const lookAlike = (draw: Draw) =>
  draw.pick([
    {
      type: "matrix",
      name: draw.name(),
      cellType: draw.pick(["radio", "checkbox"]),
      rows: ["r1"],
      columns: ["a"],
    },
    {
      type: "text",
      name: draw.name(),
      defaultValue: [{ cellType: "custom-a", type: "custom-b" }],
    },
    {
      type: "matrixdynamic",
      name: draw.name(),
      cellType: 5,
      columns: draw.pick([[null], "x", { a: 1 }]),
    },
  ]);

function element(draw: Draw, depth: number): object {
  const kinds = ["leaf", "matrix", "lookAlike"];
  if (depth < 2) kinds.push("panel", "dynamic");
  const inner = () => [element(draw, depth + 1), element(draw, depth + 1)];
  switch (draw.pick(kinds)) {
    case "matrix":
      return matrixOfQuestions(draw);
    case "lookAlike":
      return lookAlike(draw);
    case "panel":
      return { type: "panel", name: draw.name(), elements: inner() };
    case "dynamic":
      return {
        type: "paneldynamic",
        name: draw.name(),
        templateElements: inner(),
      };
    default:
      return {
        type: used(draw, draw.pick(["text", "boolean", ...UNKNOWN])),
        name: draw.name(),
      };
  }
}

function generator(seed: number) {
  let names = 0;
  const draw: Draw = {
    pick: pickFrom(seed),
    name: () => `q${++names}`,
    missing: new Set(),
  };
  return () => {
    draw.missing.clear();
    const elements = [element(draw, 0), element(draw, 0), element(draw, 0)];
    return { survey: { elements }, expected: [...draw.missing].sort() };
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
