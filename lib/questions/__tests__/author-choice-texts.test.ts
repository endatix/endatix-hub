import { Model } from "survey-core";
import { describe, expect, it } from "vitest";
import { collectAuthorChoiceTexts, isAuthorText } from "../author-choice-texts";

describe("collectAuthorChoiceTexts", () => {
  it("collects string choices, values and localized texts at any depth", () => {
    const texts = collectAuthorChoiceTexts({
      pages: [
        {
          elements: [
            { type: "radiogroup", name: "a", choices: ["Plain"] },
            {
              type: "paneldynamic",
              name: "loop",
              templateElements: [
                {
                  type: "checkbox",
                  name: "b",
                  choices: [
                    { value: "acme", text: "<b>ACME</b>" },
                    {
                      value: "globex",
                      text: { default: "Globex", de: "Globex DE" },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    expect([...texts].sort()).toEqual(
      ["<b>ACME</b>", "Globex", "Globex DE", "Plain", "acme", "globex"].sort(),
    );
  });

  it("collects matrix rows, columns, column titles and rating labels", () => {
    const texts = collectAuthorChoiceTexts({
      elements: [
        {
          type: "matrix",
          name: "m",
          rows: [{ value: "r1", text: "<b>Row</b>" }],
          columns: ["<i>Col</i>"],
        },
        {
          type: "matrixdropdown",
          name: "md",
          columns: [{ name: "c1", title: { default: "<b>Size</b>" } }],
        },
        {
          type: "rating",
          name: "r",
          rateValues: [{ value: 1, text: "<em>Poor</em>" }],
        },
      ],
    });

    expect(texts).toEqual(
      new Set([
        "r1",
        "<b>Row</b>",
        "<i>Col</i>",
        "<b>Size</b>",
        "<em>Poor</em>",
      ]),
    );
  });

  it("collects drag-categorize zone titles", () => {
    const texts = collectAuthorChoiceTexts({
      elements: [
        {
          type: "dragcategorize",
          name: "dc",
          zones: [{ value: "z1", text: "<b>Keep</b>" }],
        },
      ],
    });

    expect(texts).toEqual(new Set(["z1", "<b>Keep</b>"]));
  });

  it("skips the choices and rows carry forward fills at runtime", () => {
    // A carry-forward target's list holds whatever the sources gave this
    // respondent, written into the live model before the set is built.
    const texts = collectAuthorChoiceTexts({
      elements: [
        {
          type: "dragcategorize",
          name: "dc",
          edxCarryForwardEnabled: true,
          choices: ["<img src=x onerror=alert(1)>"],
          zones: [{ value: "z1", text: "<b>Keep</b>" }],
        },
        {
          type: "matrix",
          name: "carousel",
          edxCarryForwardEnabled: true,
          rows: ["<script>alert(1)</script>"],
          columns: ["<i>Col</i>"],
        },
      ],
    });

    expect(texts).toEqual(new Set(["z1", "<b>Keep</b>", "<i>Col</i>"]));
  });

  it("keeps the author's choices when another choice source wins over carry forward", () => {
    const texts = collectAuthorChoiceTexts({
      elements: [
        {
          type: "checkbox",
          name: "c",
          edxCarryForwardEnabled: true,
          choicesFromQuestion: "other",
          choices: ["<b>Author</b>"],
        },
      ],
    });

    expect(texts).toEqual(new Set(["<b>Author</b>"]));
  });

  it("collects nothing from a definition without choices", () => {
    expect(
      collectAuthorChoiceTexts({ elements: [{ type: "text" }] }).size,
    ).toBe(0);
  });
});

describe("isAuthorText", () => {
  it("is true for a choice text the survey's definition holds", () => {
    const survey = new Model({
      elements: [
        {
          type: "radiogroup",
          name: "a",
          choices: [{ value: "x", text: "<b>X</b>" }],
        },
      ],
    });

    expect(isAuthorText(survey, "<b>X</b>")).toBe(true);
    expect(isAuthorText(survey, "<img src=x onerror=alert(1)>")).toBe(false);
  });

  it("treats every value as not the author's without a survey", () => {
    expect(isAuthorText(null, "<b>X</b>")).toBe(false);
  });
});
