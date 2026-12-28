import { Model } from "survey-core";
import { describe, expect, it } from "vitest";
import { loadStarterSurvey } from "../load-starter-survey.server";
import { STARTER_TEMPLATES } from "../starter-templates";

/** The types a sample response can always be made for, all in the free runtime. */
const ALLOWED_TYPES = ["text", "comment", "radiogroup", "checkbox", "rating"];

describe("starter templates", () => {
  it.each(STARTER_TEMPLATES)(
    "$id loads without errors and asks only allowed question types",
    async ({ id }) => {
      // Act
      const survey = new Model(await loadStarterSurvey(id));

      // Assert
      expect(survey.jsonErrors ?? []).toEqual([]);
      const types = survey.getAllQuestions().map((q) => q.getType());
      expect(types.length).toBeGreaterThan(0);
      expect(ALLOWED_TYPES).toEqual(expect.arrayContaining(types));
    },
  );
});
