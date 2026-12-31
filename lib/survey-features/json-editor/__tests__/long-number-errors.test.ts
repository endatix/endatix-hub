import { describe, expect, it } from "vitest";
import type { JsonEditorBaseModel } from "survey-creator-core";
import { refuseLongNumbers } from "../long-number-errors";

/** Stands in for Creator's model: parsing that much JSON for real takes too long for a test. */
function modelWith(text: string) {
  class Creators {
    text = text;
    private readonly worker = { errors: [] as object[], isJsonCorrect: true };
    createTextWorker() {
      return this.worker;
    }
  }
  class Hubs extends Creators {}
  refuseLongNumbers(Hubs as unknown as new () => JsonEditorBaseModel);
  return new Hubs();
}

describe("refuseLongNumbers", () => {
  it("lists the first 100 of more long numbers than one call can take", () => {
    // Arrange
    const text = `[${"9007199254740993,".repeat(500_000)}1]`;

    // Act & Assert
    expect(modelWith(text).createTextWorker().errors).toHaveLength(100);
  });

  it("checks the text again after a check that failed", () => {
    // Arrange
    const model = modelWith("[9007199254740993]");
    Object.defineProperty(model, "text", {
      configurable: true,
      get: () => {
        throw new RangeError("Maximum call stack size exceeded");
      },
    });
    expect(() => model.createTextWorker()).toThrow(RangeError);

    // Act
    Object.defineProperty(model, "text", { value: "[9007199254740993]" });

    // Assert
    expect(model.createTextWorker().errors).toHaveLength(1);
  });
});
