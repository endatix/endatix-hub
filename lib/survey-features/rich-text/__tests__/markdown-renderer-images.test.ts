import { describe, expect, it } from "vitest";
import { SurveyModel, type QuestionRadiogroupModel } from "survey-core";
import { htmlSanitizer } from "@/lib/utils/html-sanitizer";
import { sanitizeSurveyHtml } from "@/lib/survey-features/safe-html";
import { registerMarkdownRenderer } from "../markdown-renderer";

const label = '<img src="https://example.invalid/reef.png" alt="Reef" data-image-label="Reef survey"> Reef';

describe("rendered image labels", () => {
  it("drops the stored file label from a respondent's choice markup, keeping src and alt", () => {
    const survey = new SurveyModel({ elements: [{ type: "radiogroup", name: "site", choices: [{ value: "reef", text: label }] }] });
    registerMarkdownRenderer(survey);
    const html = (survey.getQuestionByName("site") as QuestionRadiogroupModel).choices[0].locText.renderedHtml;
    expect(html).toContain('src="https://example.invalid/reef.png"');
    expect(html).toContain('alt="Reef"');
    expect(html).not.toContain("data-image-label");
  });

  it("drops the stored file label from survey HTML", () => {
    expect(sanitizeSurveyHtml(label)).not.toContain("data-image-label");
  });

  it("keeps the stored file label for the editor round-trip", () => {
    expect(htmlSanitizer.sanitize(label)).toContain('data-image-label="Reef survey"');
  });
});
