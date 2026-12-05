// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { SurveyModel, type QuestionCheckboxModel } from "survey-core";
import { htmlSanitizer } from "@/lib/utils/html-sanitizer";
import { sanitizeSurveyHtml } from "@/lib/survey-features/safe-html";
import { registerMarkdownRenderer } from "../markdown-renderer";
import {
  PENDING_IMAGE_CLASS,
  bindReservedImages,
  naturalSizePlaceholder,
  reserveImageBox,
} from "../reserved-image-box";
import { setRenderedImagePass } from "../rendered-image-pass";

function image(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.content.querySelector("img")!;
}

const ratio = (img: HTMLImageElement) => img.style.getPropertyValue("--rich-text-image-ratio");
const width = (img: HTMLImageElement) => img.style.getPropertyValue("--rich-text-image-width");

describe("the natural size an author's upload records", () => {
  it.each(["moderate", "rendered", "surveyHtml", "editor"] as const)("survives the %s preset", preset => {
    // Arrange
    const input = '<p><img src="https://example.com/a.png" data-natural-size="400x330"></p>';

    // Act
    const result = htmlSanitizer.sanitize(input, htmlSanitizer.presets[preset]);

    // Assert
    expect(result).toContain('data-natural-size="400x330"');
  });
});

describe("reserveImageBox", () => {
  it("reserves an unsized image's natural box until it loads", () => {
    // Arrange
    const img = image('<img src="https://example.com/a.png" data-natural-size="400x330" style="max-width: min(100%, 100px); height: auto;">');

    // Act
    const reserved = reserveImageBox(img);

    // Assert
    expect(reserved).toBe(true);
    expect(img.classList.contains(PENDING_IMAGE_CLASS)).toBe(true);
    expect([ratio(img), width(img)]).toEqual(["400 / 330", "400px"]);
    expect(img.style.maxWidth).toBe("min(100%, 100px)");
  });

  it.each([
    ["a style width", 'style="width: 100%; max-width: 100px; height: auto;"'],
    ["a width attribute", 'width="120"'],
    ["a style height", 'style="height: 50px;"'],
    ["a height attribute", 'height="50"'],
    ["a srcset", 'srcset="https://example.com/a.png 2x"'],
  ])("keeps the author's size with %s, reserving only the proportions", (_label, sizing) => {
    // Arrange
    const img = image(`<img src="https://example.com/a.png" data-natural-size="400x330" ${sizing}>`);

    // Act
    reserveImageBox(img);

    // Assert
    expect([ratio(img), width(img)]).toEqual(["400 / 330", ""]);
  });

  it.each([
    ["no record", '<img src="https://example.com/a.png">'],
    ["a broken record", '<img src="https://example.com/a.png" data-natural-size="wide">'],
    ["a zero size", '<img src="https://example.com/a.png" data-natural-size="0x330">'],
    ["an authored width and height", '<img src="https://example.com/a.png" data-natural-size="400x330" width="120" height="80">'],
  ])("leaves an image with %s as it is", (_label, html) => {
    // Arrange
    const img = image(html);
    const before = img.outerHTML;

    // Act
    const reserved = reserveImageBox(img);

    // Assert
    expect(reserved).toBe(false);
    expect(img.outerHTML).toBe(before);
  });

  it("releases an image that loaded before the container was bound", () => {
    // Arrange
    const root = document.createElement("div");
    const img = image('<img src="https://example.com/a.png" data-natural-size="400x330">');
    reserveImageBox(img);
    Object.defineProperties(img, { complete: { value: true }, naturalWidth: { value: 400 } });
    root.append(img);

    // Act
    bindReservedImages(root)();

    // Assert
    expect(img.classList.contains(PENDING_IMAGE_CLASS)).toBe(false);
  });

  it("releases an image that failed before the container was bound", () => {
    // Arrange
    const root = document.createElement("div");
    const img = image('<img src="https://example.com/missing.png" data-natural-size="400x330">');
    reserveImageBox(img);
    Object.defineProperties(img, { complete: { value: true }, naturalWidth: { value: 0 } });
    root.append(img);

    // Act
    bindReservedImages(root)();

    // Assert
    expect(img.classList.contains(PENDING_IMAGE_CLASS)).toBe(false);
  });

  it("keeps the box of an image still waiting for its source when the container is bound", () => {
    // Arrange
    const root = document.createElement("div");
    const img = image('<img alt="" data-natural-size="400x330">');
    reserveImageBox(img);
    root.append(img);

    // Act
    bindReservedImages(root)();

    // Assert
    expect(img.classList.contains(PENDING_IMAGE_CLASS)).toBe(true);
  });

  it.each(["load", "error"])("lets the image take its own box once it fires %s", type => {
    // Arrange
    const root = document.createElement("div");
    const img = image('<img src="https://example.com/a.png" data-natural-size="400x330">');
    reserveImageBox(img);
    root.append(img);
    const unbind = bindReservedImages(root);

    // Act
    img.dispatchEvent(new Event(type));
    unbind();

    // Assert
    expect(img.classList.contains(PENDING_IMAGE_CLASS)).toBe(false);
    expect([ratio(img), width(img)]).toEqual(["", ""]);
  });
});

describe("naturalSizePlaceholder", () => {
  it("is a transparent image of the recorded natural size, which keeps the box reserved when it loads", () => {
    // Arrange
    const root = document.createElement("div");
    const img = image('<img alt="Reef" data-natural-size="400x330">');
    reserveImageBox(img);
    root.append(img);
    const unbind = bindReservedImages(root);
    const placeholder = naturalSizePlaceholder(img)!;

    // Act
    img.setAttribute("src", placeholder);
    img.dispatchEvent(new Event("load"));
    unbind();

    // Assert
    expect(decodeURIComponent(placeholder)).toBe('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="400" height="330"/>');
    expect(img.classList.contains(PENDING_IMAGE_CLASS)).toBe(true);
  });

  it("is none for an image without a record", () => {
    expect(naturalSizePlaceholder(image('<img src="https://example.com/a.png">'))).toBeNull();
  });
});

describe("the rendered image pass", () => {
  const label = '<img src="https://example.com/a.png" data-natural-size="400x330"> Reef';

  function choiceHtml(survey: SurveyModel) {
    return (survey.getQuestionByName("site") as QuestionCheckboxModel).choices[0].locText.renderedHtml;
  }

  function survey() {
    return new SurveyModel({
      elements: [
        { type: "checkbox", name: "site", choices: [{ value: "reef", text: label }] },
        { type: "html", name: "intro", html: label },
      ],
    });
  }

  it("runs on every image of a survey's rich text and survey HTML", () => {
    // Arrange
    const model = survey();
    registerMarkdownRenderer(model);

    // Act
    const unset = setRenderedImagePass(model, img => img.setAttribute("alt", "seen"));
    const html = [choiceHtml(model), model.processHtml(label, "html")];
    unset();

    // Assert
    expect(html.every(text => text.includes('alt="seen"'))).toBe(true);
  });

  it("leaves rendered markup as it was without a pass, and after it is unset", () => {
    // Arrange
    const model = survey();
    registerMarkdownRenderer(model);
    const before = choiceHtml(model);
    setRenderedImagePass(model, img => img.setAttribute("alt", "seen"))();

    // Act
    const html = [new SurveyModel().processHtml(label, "html"), sanitizeSurveyHtml(label)];

    // Assert
    expect(before).not.toContain("seen");
    expect(html[0]).toBe(html[1]);
  });
});
