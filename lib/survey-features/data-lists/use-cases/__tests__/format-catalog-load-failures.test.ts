import { describe, expect, it } from "vitest";
import { formatCatalogLoadFailures } from "../format-catalog-load-failures";

const NOT_FOUND = "Data list not found.";

describe("formatCatalogLoadFailures", () => {
  it("names the one question bound to the failed list", () => {
    // Act
    const message = formatCatalogLoadFailures([
      { questionNames: ["City"], message: NOT_FOUND },
    ]);

    // Assert
    expect(message).toBe('Question "City": Data list not found.');
  });

  it("names every question when several share one failed list", () => {
    // Act
    const message = formatCatalogLoadFailures([
      { questionNames: ["City", "Town"], message: NOT_FOUND },
    ]);

    // Assert
    expect(message).toBe('Questions "City", "Town": Data list not found.');
  });

  it("names the first three questions and counts the lists when many fail alike", () => {
    // Arrange
    const failures = Array.from({ length: 474 }, (_, index) => ({
      questionNames: [`Question ${index + 1}`],
      message: NOT_FOUND,
    }));

    // Act
    const message = formatCatalogLoadFailures(failures);

    // Assert
    expect(message).toBe(
      'Questions "Question 1", "Question 2", "Question 3" and 471 more: Data list not found. (474 data lists)',
    );
  });

  it("gives a general reason when the lists fail for different reasons", () => {
    // Act
    const message = formatCatalogLoadFailures([
      { questionNames: ["City"], message: NOT_FOUND },
      { questionNames: ["Region"], message: "Request failed" },
    ]);

    // Assert
    expect(message).toBe(
      'Questions "City", "Region": Data lists couldn\'t be loaded for translations. (2 data lists)',
    );
  });
});
