import { describe, expect, it } from "vitest";
import { collectRichTextImageSources } from "../rich-text-image-sources";

describe("collectRichTextImageSources", () => {
  it("includes each authored locale of a matrix column's inline choices", () => {
    // Arrange
    const first = "https://store/content/f/1/one.png";
    const french = "https://store/content/t/7/deux.png";
    const definition = {
      elements: [
        {
          type: "matrixdropdown",
          columns: [
            {
              name: "rating",
              cellType: "radiogroup",
              choices: [
                {
                  value: "1",
                  text: {
                    default: `<img src="${first}">`,
                    fr: `<img src="${french}">`,
                  },
                },
              ],
            },
          ],
        },
      ],
    };

    // Act & Assert
    expect([...collectRichTextImageSources(definition)]).toEqual([
      first,
      french,
    ]);
  });

  it("collects localized authored images without treating values or remote catalogs as content", () => {
    // Arrange
    const image = '<img alt="Logo" src="https://store/content/t/17/logo.png">';
    const definition = {
      pages: [
        {
          elements: [
            {
              choices: [
                {
                  value: '<img src="ignored">',
                  text: { fr: image, default: image },
                },
              ],
              defaultValue: { text: '<img src="answer">' },
              choicesByUrl: {
                url: "https://example.invalid/catalog",
                imageLinkName: "photo",
              },
            },
          ],
        },
      ],
    };

    // Act & Assert
    expect([...collectRichTextImageSources(definition)]).toEqual([
      "https://store/content/t/17/logo.png",
    ]);
  });

  const image = "https://store/content/f/1/authored.png";
  const html = `<img src="${image}">`;
  it.each([
    [
      "matrixdropdown column title",
      { type: "matrixdropdown", columns: [{ name: "c", title: html }] },
    ],
    ["rateValues", { type: "rating", rateValues: [{ value: 1, text: html }] }],
    [
      "multipletext items",
      { type: "multipletext", items: [{ name: "a", title: html }] },
    ],
    ["labelTrue", { type: "boolean", labelTrue: html }],
    ["labelFalse", { type: "boolean", labelFalse: { default: html } }],
    ["templateTitle", { type: "paneldynamic", templateTitle: html }],
  ])("collects an image authored in %s", (_label, element) => {
    // Act
    const sources = collectRichTextImageSources({ elements: [element] });

    // Assert
    expect([...sources]).toEqual([image]);
  });

  it("collects images from the completed, completed-before and loading pages", () => {
    // Arrange
    const sources = (name: string) => `<img src="https://store/content/f/1/${name}.png">`;
    const definition = {
      completedHtml: sources("done"),
      completedHtmlOnCondition: [{ expression: "{a} = 1", html: sources("branch") }],
      completedBeforeHtml: sources("before"),
      loadingHtml: sources("loading"),
    };

    // Act & Assert
    expect([...collectRichTextImageSources(definition)]).toEqual(
      ["done", "branch", "before", "loading"].map((name) => `https://store/content/f/1/${name}.png`),
    );
  });

  it("skips answer values of boolean, matrix and trigger properties", () => {
    // Arrange
    const definition = {
      triggers: [{ type: "setvalue", setValue: html }],
      elements: [
        {
          type: "boolean",
          valueTrue: html,
          valueFalse: html,
          correctAnswer: html,
        },
        { type: "matrixdynamic", defaultRowValue: { a: html } },
        { type: "paneldynamic", defaultPanelValue: { a: html } },
        { type: "radiogroup", choices: [html] },
      ],
    };

    // Act & Assert
    expect([...collectRichTextImageSources(definition)]).toEqual([image]);
  });
});
