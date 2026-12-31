import { SurveyModel, type TextMarkdownEvent } from "survey-core";
import { describe, expect, it } from "vitest";
import { registerMarkdownRenderer } from "../markdown-renderer";

describe("registerMarkdownRenderer on a very large first paragraph", () => {
  it("renders a paragraph holding a large embedded image", () => {
    // Arrange
    const survey = new SurveyModel();
    registerMarkdownRenderer(survey);
    const data = "A".repeat(5_000_000);
    const options = {
      text: `<p><img src="data:image/png;base64,${data}"></p>`,
      html: "",
    } as TextMarkdownEvent;

    // Act
    survey.onTextMarkdown.fire(survey, options);

    // Assert
    const html = options.html ?? "";
    expect(html.startsWith("<img ")).toBe(true);
    expect(html.includes(data)).toBe(true);
  });
});
