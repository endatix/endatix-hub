import { describe, expect, it } from "vitest";
import { collectAuthorChoiceTexts } from "../author-choice-texts";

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

  it("collects nothing from a definition without choices", () => {
    expect(
      collectAuthorChoiceTexts({ elements: [{ type: "text" }] }).size,
    ).toBe(0);
  });
});
