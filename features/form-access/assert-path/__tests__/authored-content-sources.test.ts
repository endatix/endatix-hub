import { describe, expect, it } from "vitest";
import { collectAuthoredContentSources } from "../authored-content-sources";

describe("collectAuthoredContentSources", () => {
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
    expect([...collectAuthoredContentSources(definition)]).toEqual([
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
    expect([...collectAuthoredContentSources(definition)]).toEqual([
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
    const sources = collectAuthoredContentSources({ elements: [element] });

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
    expect([...collectAuthoredContentSources(definition)]).toEqual(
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
    expect([...collectAuthoredContentSources(definition)]).toEqual([image]);
  });
  it("collects content links held as plain property values", () => {
    // Arrange
    const link = (name: string) => `https://store/content/f/1/${name}.png`;
    const definition = {
      logo: { default: link("logo"), de: link("logo-de") },
      backgroundImage: link("background"),
      elements: [
        { type: "image", imageLink: link("image") },
        { type: "imagepicker", choices: [{ value: "a", imageLink: link("choice") }] },
        { type: "signaturepad", backgroundImage: link("signature") },
        { type: "matrix", rows: [{ value: "r", imageUrl: link("row") }] },
      ],
    };

    // Act & Assert
    expect([...collectAuthoredContentSources(definition)]).toEqual(
      ["logo", "logo-de", "background", "image", "choice", "signature", "row"].map((name) => link(name)),
    );
  });

  it("skips plain links held as answers", () => {
    // Act & Assert
    expect([
      ...collectAuthoredContentSources({
        elements: [{ type: "text", defaultValue: "https://store/content/f/1/answer.png" }],
      }),
    ]).toEqual([]);
  });

  it("does not read a link out of plain text", () => {
    // Act & Assert
    expect([
      ...collectAuthoredContentSources({ title: "See https://store/content/f/1/a.png here" }),
    ]).toEqual([]);
  });
  it.each([
    ["a CSS url()", (u: string) => `<div style="background-image: url('${u}')">Banner</div>`],
    ["a bare CSS url() value", (u: string) => `url(${u})`],
    ["a file link", (u: string) => `<a href="${u}">Download the brochure</a>`],
    ["a video source", (u: string) => `<video src="${u}"></video>`],
    ["a video poster", (u: string) => `<video poster="${u}"></video>`],
    ["a nested source", (u: string) => `<video><source src="${u}" type="video/mp4"></video>`],
    ["an audio source", (u: string) => `<audio src="${u}"></audio>`],
    ["an escaped query string", (u: string) => `<img src="${u}?v=2&amp;w=80">`],
  ])("collects %s in authored markup", (name, markup) => {
    // Arrange
    const link = "https://store/content/f/1/file.png";

    // Act
    const sources = [...collectAuthoredContentSources({ elements: [{ type: "html", html: markup(link) }] })];

    // Assert
    expect(sources).toEqual([name === "an escaped query string" ? `${link}?v=2&w=80` : link]);
  });
});

describe("collectAuthoredContentSources on very large content", () => {
  /** The most one save may send, in characters. */
  const SIZE_LIMIT = 20_000_000;
  const link = "https://store/content/f/1/file.png";

  it("reads repeated address openings quickly", () => {
    // Arrange
    const opening = "url(";
    const text = `${opening.repeat(SIZE_LIMIT / opening.length)} no-repeat url(${link})`;
    const started = performance.now();

    // Act
    const sources = [...collectAuthoredContentSources({ title: text })];

    // Assert
    expect(sources).toEqual([link]);
    expect(performance.now() - started).toBeLessThan(5_000);
  });

  it.each([
    ["a double-quoted address with parentheses", `url("${link}?v=(1)")`, [`${link}?v=(1)`]],
    ["a single-quoted address with parentheses", `url('https://store/a(1).png')`, ["https://store/a(1).png"]],
    ["spaces around an unquoted address", `url(  ${link}  )`, [link]],
    ["two addresses", `url(${link}), url(${link}?w=2)`, [link, `${link}?w=2`]],
    ["an unquoted address up to its first closing parenthesis", "url(https://store/a(1).png)", ["https://store/a(1"]],
    ["nothing from an address wrapped twice", `url(url(${link}))`, []],
    ["nothing from an unquoted address with no closing parenthesis", `url(${link} no-repeat`, []],
    ["an address inside quotes that do not close the url", `url("url(${link})" 2x)`, [link]],
  ])("reads %s", (_name, style, expected) => {
    // Act & Assert
    expect([...collectAuthoredContentSources({ style })]).toEqual(expected);
  });
});
