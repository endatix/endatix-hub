import { describe, expect, it } from "vitest";
import { manualFindings } from "../diagnostic-findings";
import { analyzeSurvey } from "../form-diagnostics-logic";

const context = { remainingBytes: 0, pages: 1, audience: 0 };
const named = (definition: string) =>
  analyzeSurvey(definition).longNumberQuestions;

describe("whole numbers above what a browser holds exactly", () => {
  it("names the nearest question of each, nested ones included, once", () => {
    // Arrange
    const definition = `{"pages":[{"name":"p1","elements":[
      {"type":"radiogroup","name":"account","choices":[9007199254740993,{"value":-12345678901234567890}]},
      {"type":"panel","name":"panel1","elements":[
        {"type":"text","name":"code","defaultValue":10000000000000000}]},
      {"type":"matrixdynamic","name":"rows","columns":[
        {"name":"id","defaultValue":9007199254740993}]},
      {"type":"text","name":"safe","defaultValue":9007199254740991,"max":1.5}]}]}`;

    // Act
    const questions = named(definition);

    // Assert
    expect(questions).toEqual(["account", "code", "rows"]);
  });

  it("puts one outside every question down to the form's settings", () => {
    // Arrange
    const definition = `{"calculatedValues":[{"name":"c","expression":"1"}],"maxTimeToFinish":9007199254740993}`;

    // Act & Assert
    expect(named(definition)).toEqual(["form settings"]);
  });

  it("is a finding only when there is one, and names the questions", () => {
    // Arrange
    const stats = analyzeSurvey(
      `{"elements":[{"type":"text","name":"code","defaultValue":9007199254740993}]}`,
    );

    // Act
    const findings = manualFindings(stats, context);

    // Assert
    expect(findings).toMatchObject([{ id: "numbers", evidence: "In: code" }]);
    expect(manualFindings(analyzeSurvey("{}"), context)).toEqual([]);
  });
});
