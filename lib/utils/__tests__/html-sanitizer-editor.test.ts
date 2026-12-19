import { describe, expect, it } from "vitest";
import { htmlSanitizer } from "../html-sanitizer";

describe("htmlSanitizer editor preset", () => {
  it("keeps the editor-only image label that the survey-HTML preset drops", () => {
    // Arrange
    const input =
      '<div><img src="https://example.com/a.png" alt="A" data-image-label="Reef"></div>';

    // Act
    const editor = htmlSanitizer.sanitize(input, htmlSanitizer.presets.editor);
    const rendered = htmlSanitizer.sanitize(
      input,
      htmlSanitizer.presets.surveyHtml,
    );

    // Assert
    expect(editor).toContain('data-image-label="Reef"');
    expect(editor).toContain("<div>");
    expect(rendered).not.toContain("data-image-label");
  });

  it("drops scripts and event handlers like the survey-HTML preset", () => {
    // Arrange
    const input =
      '<p onclick="x()">Text<script>x()</script><img src="javascript:x()" data-image-label="Reef"></p>';

    // Act
    const result = htmlSanitizer.sanitize(input, htmlSanitizer.presets.editor);

    // Assert
    expect(result).not.toMatch(/script|onclick|javascript:/);
  });
});

describe("htmlSanitizer line breaks", () => {
  it.each(["moderate", "rendered", "surveyHtml", "editor"] as const)(
    "keeps an author's line break in the %s preset",
    (preset) => {
      // Act
      const result = htmlSanitizer.sanitize(
        "<p>One<br>Two</p><p><br></p>",
        htmlSanitizer.presets[preset],
      );

      // Assert
      expect(result).toBe("<p>One<br />Two</p><p><br /></p>");
    },
  );
});
