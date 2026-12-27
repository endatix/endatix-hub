// @vitest-environment jsdom
import { ComponentCollection, Model } from "survey-core";
import { describe, expect, it } from "vitest";
import { buildSampleResponse } from "../build-sample-response";

const CHOICES = ["red", "green", "blue"];
const form = (...elements: object[]) => ({ elements });
const required = (question: object) => ({
  name: "q",
  isRequired: true,
  ...question,
});

function answers(definition: object): Record<string, unknown> {
  const sample = buildSampleResponse(definition);
  if (!sample.ok) {
    throw new Error(`blocked by ${JSON.stringify(sample.blockedBy)}`);
  }
  return sample.data;
}

/** What a respondent's survey says about the sample. */
function isValid(definition: object, data: Record<string, unknown>) {
  const model = new Model(definition);
  model.data = data;
  return model.validate(false);
}

describe("buildSampleResponse", () => {
  it.each([
    ["text", { type: "text" }],
    ["email", { type: "text", inputType: "email" }],
    ["email validator", { type: "text", validators: [{ type: "email" }] }],
    ["url", { type: "text", inputType: "url" }],
    ["phone", { type: "text", inputType: "tel" }],
    ["color", { type: "text", inputType: "color" }],
    ["number", { type: "text", inputType: "number", min: 18, max: 99 }],
    [
      "numeric validator",
      {
        type: "text",
        validators: [{ type: "numeric", minValue: 1000, maxValue: 1010 }],
      },
    ],
    ["date", { type: "text", inputType: "date", min: "2031-05-01" }],
    ["past date", { type: "text", inputType: "date", max: "1999-12-31" }],
    ["date and time", { type: "text", inputType: "datetime-local" }],
    ["month", { type: "text", inputType: "month" }],
    ["week", { type: "text", inputType: "week" }],
    ["time", { type: "text", inputType: "time" }],
    [
      "text of a set length",
      {
        type: "text",
        validators: [{ type: "text", minLength: 40, maxLength: 45 }],
      },
    ],
    ["short text", { type: "text", maxLength: 4 }],
    [
      "digits only",
      { type: "text", validators: [{ type: "regex", regex: "^\\d{5}$" }] },
    ],
    ["comment", { type: "comment", maxLength: 10 }],
    ["yes or no", { type: "boolean" }],
    ["own yes and no", { type: "boolean", valueTrue: "Y", valueFalse: "N" }],
    ["rating", { type: "rating", rateMax: 7 }],
    ["slider", { type: "slider", min: 10, max: 20, step: 5 }],
    ["range slider", { type: "slider", sliderType: "range" }],
    ["radio group", { type: "radiogroup", choices: CHOICES }],
    ["dropdown", { type: "dropdown", choices: CHOICES }],
    ["image picker", { type: "imagepicker", choices: CHOICES }],
    [
      "image picker, several",
      { type: "imagepicker", multiSelect: true, choices: CHOICES },
    ],
    [
      "checkboxes",
      { type: "checkbox", choices: CHOICES, minSelectedChoices: 3 },
    ],
    [
      "tag box, one at most",
      { type: "tagbox", choices: CHOICES, maxSelectedChoices: 1 },
    ],
    ["ranking", { type: "ranking", choices: CHOICES }],
    [
      "ranking of a selection",
      {
        type: "ranking",
        choices: CHOICES,
        selectToRankEnabled: true,
        minSelectedChoices: 2,
        maxSelectedChoices: 2,
      },
    ],
    [
      "matrix",
      {
        type: "matrix",
        columns: [1, 2, 3],
        rows: ["a", "b"],
        isAllRowRequired: true,
        eachRowUnique: true,
      },
    ],
    [
      "matrix of dropdowns",
      {
        type: "matrixdropdown",
        columns: [{ name: "c", cellType: "dropdown", isRequired: true }],
        choices: CHOICES,
        rows: ["a", "b"],
      },
    ],
    [
      "dynamic matrix",
      {
        type: "matrixdynamic",
        rowCount: 0,
        minRowCount: 0,
        columns: [{ name: "c", cellType: "text", isRequired: true }],
      },
    ],
    [
      "multiple text",
      {
        type: "multipletext",
        items: [
          { name: "a", isRequired: true, inputType: "email" },
          { name: "b", isRequired: true },
        ],
      },
    ],
    [
      "dynamic matrix whose rows must differ",
      {
        type: "matrixdynamic",
        rowCount: 3,
        columns: [
          { name: "c", cellType: "text", isRequired: true, isUnique: true },
          { name: "d", cellType: "dropdown", isRequired: true, isUnique: true },
        ],
        choices: CHOICES,
      },
    ],
    [
      "dynamic panel with a key",
      {
        type: "paneldynamic",
        panelCount: 2,
        keyName: "p",
        templateElements: [{ type: "text", name: "p", isRequired: true }],
      },
    ],
    [
      "dynamic panel in a dynamic panel",
      {
        type: "paneldynamic",
        templateElements: [
          {
            type: "paneldynamic",
            name: "inner",
            isRequired: true,
            templateElements: [{ type: "text", name: "p", isRequired: true }],
          },
        ],
      },
    ],
    [
      "checkboxes with an answer count",
      {
        type: "checkbox",
        choices: CHOICES,
        validators: [{ type: "answercount", minCount: 3 }],
      },
    ],
    [
      "date of birth",
      {
        type: "text",
        inputType: "date",
        validators: [{ type: "expression", expression: "age({q}) >= 18" }],
      },
    ],
    [
      "phone of ten digits",
      {
        type: "text",
        inputType: "tel",
        validators: [{ type: "regex", regex: "^\\d{10}$" }],
      },
    ],
    ["short email", { type: "text", inputType: "email", maxLength: 10 }],
    [
      "range slider with limits",
      { type: "slider", sliderType: "range", maxRangeLength: 10 },
    ],
    [
      "dynamic panel",
      {
        type: "paneldynamic",
        templateElements: [{ type: "text", name: "p", isRequired: true }],
      },
    ],
  ])("answers a required %s", (_name, question) => {
    // Arrange
    const definition = form(required(question));

    // Act
    const data = answers(definition);

    // Assert
    expect(data.q).toBeDefined();
    expect(isValid(definition, data)).toBe(true);
  });

  it("fills a masked text as it would be stored", () => {
    // Arrange
    const definition = form(
      required({
        type: "text",
        maskType: "pattern",
        maskSettings: { pattern: "(999) 99-aa", saveMaskedValue: true },
      }),
    );

    // Act
    const data = answers(definition);

    // Assert
    expect(data.q).toMatch(/^\(\d{3}\) \d{2}-[a-z]{2}$/i);
  });

  it.each([
    [
      "date",
      { maskType: "datetime", maskSettings: { pattern: "mm/dd/yyyy" } },
      "2026-01-15",
    ],
    ["number", { maskType: "numeric", maskSettings: { min: 200 } }, 1000],
    [
      "pattern with a letter of its own",
      {
        maskType: "pattern",
        maskSettings: { pattern: "\\a99", saveMaskedValue: true },
      },
      "a55",
    ],
  ])("keeps to a %s mask", (_name, mask, value) => {
    // Arrange
    const definition = form(required({ type: "text", ...mask }));

    // Act & Assert
    expect(answers(definition)).toEqual({ q: value });
  });

  it.each([
    ["date mask", { maskType: "datetime" }, "2026-01-15"],
    [
      "time mask",
      {
        maskType: "datetime",
        maskSettings: { patternPreset: "localetime", saveMaskedValue: true },
      },
      "10:30 AM",
    ],
    // Nothing can be typed into it.
    ["pattern mask", { maskType: "pattern" }, undefined],
  ])("copes with a %s without a pattern", (_name, mask, value) => {
    // Arrange
    const definition = form(
      { type: "text", name: "optional", ...mask },
      required({ type: "text" }),
    );

    // Act
    const data = answers(definition);

    // Assert
    expect(data.optional).toBe(value);
    expect(data.q).toBe("Sample answer");
    expect(isValid(definition, data)).toBe(true);
  });

  it("names a required pattern mask without a pattern as what blocks", () => {
    // Arrange
    const definition = form(required({ type: "text", maskType: "pattern" }));

    // Act
    const sample = buildSampleResponse(definition);

    // Assert
    expect(sample).toEqual({
      ok: false,
      blockedBy: [{ name: "q", title: "q" }],
    });
  });

  it("completes a matrix that has a default for one row", () => {
    // Arrange
    const definition = form({
      type: "matrix",
      name: "q",
      columns: [1, 2],
      rows: ["a", "b"],
      isAllRowRequired: true,
      defaultValue: { a: 2 },
    });

    // Act & Assert
    expect(answers(definition)).toEqual({ q: { a: 2, b: 2 } });
  });

  it("picks real choices, not Other, None or a disabled one", () => {
    // Arrange
    const definition = form({
      type: "checkbox",
      name: "q",
      showOtherItem: true,
      showNoneItem: true,
      showSelectAllItem: true,
      choices: [{ value: "off", enableIf: "1 = 2" }, "red"],
    });

    // Act & Assert
    expect(answers(definition)).toEqual({ q: ["red"] });
  });

  it("answers a composite question part by part", () => {
    // Arrange
    ComponentCollection.Instance.add({
      name: "sampleaddress",
      elementsJSON: [{ type: "text", name: "city", isRequired: true }],
    });
    ComponentCollection.Instance.add({
      name: "samplecolor",
      questionJSON: { type: "dropdown", choices: CHOICES },
    });
    const definition = form(
      { type: "sampleaddress", name: "address" },
      { type: "samplecolor", name: "color", isRequired: true },
    );

    // Act
    const data = answers(definition);

    // Assert
    expect(data).toEqual({
      address: { city: expect.any(String) },
      color: expect.any(String),
    });
  });

  it("gives the same answers for the same form, also when it shuffles", () => {
    // Arrange
    const definition = {
      questionOrder: "random",
      elements: [
        {
          type: "radiogroup",
          name: "q",
          choicesOrder: "random",
          choices: Array.from({ length: 50 }, (_, index) => index),
        },
        { type: "text", name: "d", inputType: "date" },
      ],
    };

    // Act
    const samples = Array.from({ length: 5 }, () => answers(definition));

    // Assert
    expect(new Set(samples.map((data) => JSON.stringify(data))).size).toBe(1);
  });

  it("answers what the earlier answers reveal, and nothing that is hidden", () => {
    // Arrange
    const definition = {
      pages: [
        {
          elements: [
            { type: "radiogroup", name: "color", choices: ["red"] },
            { type: "text", name: "why", visibleIf: "{color} = 'red'" },
            { type: "text", name: "never", visibleIf: "{color} = 'blue'" },
          ],
        },
        {
          visibleIf: "{why} notempty",
          elements: [{ type: "text", name: "more", isRequired: true }],
        },
        {
          visibleIf: "{color} = 'blue'",
          elements: [{ type: "text", name: "other", isRequired: true }],
        },
      ],
    };

    // Act & Assert
    expect(Object.keys(answers(definition))).toEqual(["color", "why", "more"]);
  });

  it("answers an earlier question that a later page reveals", () => {
    // Arrange
    const definition = {
      pages: [
        {
          elements: [
            { type: "text", name: "first" },
            {
              type: "text",
              name: "late",
              isRequired: true,
              visibleIf: "{second} notempty",
            },
          ],
        },
        { elements: [{ type: "text", name: "second" }] },
      ],
    };

    // Act & Assert
    expect(answers(definition)).toHaveProperty("late");
  });

  it("keeps default values and leaves read-only questions alone", () => {
    // Arrange
    const definition = form(
      { type: "text", name: "kept", defaultValue: "mine" },
      { type: "text", name: "locked", readOnly: true },
    );

    // Act & Assert
    expect(answers(definition)).toEqual({ kept: "mine" });
  });

  it("answers the start page and stops where the form ends", () => {
    // Arrange
    const definition = {
      firstPageIsStartPage: true,
      triggers: [{ type: "complete", expression: "{color} notempty" }],
      pages: [
        { elements: [{ type: "text", name: "who", isRequired: true }] },
        { elements: [{ type: "dropdown", name: "color", choices: CHOICES }] },
        { elements: [{ type: "file", name: "cv", isRequired: true }] },
      ],
    };

    // Act & Assert
    expect(Object.keys(answers(definition))).toEqual(["who", "color"]);
  });

  it("prefers answers that go through the whole form", () => {
    // Arrange
    const definition = {
      triggers: [{ type: "complete", expression: "{adult} = 'no'" }],
      pages: [
        {
          elements: [
            { type: "radiogroup", name: "adult", choices: ["no", "yes"] },
          ],
        },
        { elements: [{ type: "text", name: "job" }] },
      ],
    };

    // Act & Assert
    expect(answers(definition)).toMatchObject({
      adult: "yes",
      job: expect.any(String),
    });
  });

  it("names every required question it cannot answer, in plain text", () => {
    // Arrange
    const definition = {
      pages: [
        {
          elements: [
            {
              type: "file",
              name: "cv",
              title: "Your <b>CV</b>",
              isRequired: true,
            },
            { type: "file", name: "photo" },
          ],
        },
        {
          elements: [
            { type: "signaturepad", name: "sign", isRequired: true },
            {
              type: "dropdown",
              name: "country",
              isRequired: true,
              choicesByUrl: { url: "https://example.com/countries" },
            },
            {
              type: "text",
              name: "code",
              isRequired: true,
              validators: [{ type: "regex", regex: "^QX-7{9}$" }],
            },
          ],
        },
      ],
    };

    // Act
    const sample = buildSampleResponse(definition);

    // Assert
    expect(sample).toEqual({
      ok: false,
      blockedBy: [
        { name: "cv", title: "Your CV" },
        { name: "sign", title: "sign" },
        { name: "country", title: "country" },
        { name: "code", title: "code" },
      ],
    });
  });

  it("leaves out an optional question it cannot answer", () => {
    // Arrange
    const definition = form(
      {
        type: "text",
        name: "code",
        validators: [{ type: "regex", regex: "^QX-7{9}$" }],
      },
      { type: "text", name: "name" },
    );

    // Act & Assert
    expect(Object.keys(answers(definition))).toEqual(["name"]);
  });

  it("sends nothing, sets no cookie, goes nowhere and keeps the definition", () => {
    // Arrange
    const definition = {
      cookieName: "answered",
      navigateToUrl: "#gone",
      surveyPostId: "post",
      elements: [{ type: "text", name: "q" }],
    };
    const before = structuredClone(definition);

    // Act
    answers(definition);

    // Assert
    expect(document.cookie).not.toContain("answered");
    expect(window.location.hash).toBe("");
    expect(definition).toEqual(before);
  });

  it("binds the form's features to the model before it answers", () => {
    // Arrange
    const bind = (model: Model) => model.setVariable("ready", true);
    const definition = form({
      type: "text",
      name: "q",
      visibleIf: "{ready} = true",
    });

    // Act
    const sample = buildSampleResponse(definition, bind);

    // Assert
    expect(sample).toMatchObject({ ok: true, data: { q: expect.any(String) } });
  });

  it("leaves out the pages that a skip trigger jumps over", () => {
    // Arrange
    const definition = {
      triggers: [{ type: "skip", expression: "{a} notempty", gotoName: "z" }],
      pages: [
        { elements: [{ type: "radiogroup", name: "a", choices: CHOICES }] },
        {
          elements: [
            { type: "file", name: "cv", isRequired: true },
            { type: "text", name: "skipped" },
          ],
        },
        { elements: [{ type: "text", name: "z" }] },
      ],
    };

    // Act & Assert
    expect(Object.keys(answers(definition))).toEqual(["a", "z"]);
  });

  it.each([
    [
      "an optional list whose entries need a file",
      [
        {
          type: "paneldynamic",
          name: "references",
          templateElements: [{ type: "file", name: "f", isRequired: true }],
        },
        {
          type: "matrixdynamic",
          name: "files",
          rowCount: 0,
          columns: [{ name: "f", cellType: "file", isRequired: true }],
        },
      ],
    ],
    [
      "an optional comment that asks for a signature",
      [
        { type: "comment", name: "why" },
        {
          type: "signaturepad",
          name: "sign",
          isRequired: true,
          visibleIf: "{why} notempty",
        },
      ],
    ],
    [
      "a choice that asks for a file",
      [
        {
          type: "radiogroup",
          name: "a",
          isRequired: true,
          choices: [1, 2, 3, "no"],
        },
        { type: "file", name: "f", isRequired: true, visibleIf: "{a} <> 'no'" },
      ],
    ],
    [
      "two choices with the way past a file in different places",
      [
        {
          type: "radiogroup",
          name: "a",
          isRequired: true,
          choices: ["yes", "no"],
        },
        { type: "file", name: "f", isRequired: true, visibleIf: "{a} = 'yes'" },
        {
          type: "radiogroup",
          name: "b",
          isRequired: true,
          choices: ["no", "yes"],
        },
        { type: "file", name: "g", isRequired: true, visibleIf: "{b} = 'yes'" },
      ],
    ],
    [
      "a type nobody installed, which a respondent never sees",
      [{ type: "notregistered", name: "map", isRequired: true }],
    ],
  ])("is not blocked by %s", (_name, elements) => {
    // Arrange
    const definition = form(...elements);

    // Act
    const data = answers(definition);

    // Assert
    expect(isValid(definition, data)).toBe(true);
  });

  it.each([
    [
      "a question inside a list",
      {
        type: "paneldynamic",
        name: "children",
        panelCount: 2,
        templateElements: [
          {
            type: "file",
            name: "proof",
            title: "Certificate",
            isRequired: true,
          },
        ],
      },
      "Certificate",
    ],
    [
      "a required panel",
      {
        type: "panel",
        name: "contact",
        title: "Contact",
        isRequired: true,
        elements: [{ type: "file", name: "f" }],
      },
      "Contact",
    ],
  ])("names %s once", (_name, element, title) => {
    // Act
    const sample = buildSampleResponse(form(element));

    // Assert
    expect(sample).toMatchObject({ ok: false, blockedBy: [{ title }] });
  });

  it("answers one question of a required panel", () => {
    // Arrange
    const definition = form(
      {
        type: "panel",
        name: "contact",
        isRequired: true,
        elements: [{ type: "text", name: "phone" }],
      },
      { type: "comment", name: "why" },
      {
        type: "file",
        name: "f",
        isRequired: true,
        visibleIf: "{why} notempty",
      },
    );

    // Act & Assert
    expect(Object.keys(answers(definition))).toEqual(["phone"]);
  });

  it("passes an age limit that would end the form", () => {
    // Arrange
    const definition = {
      triggers: [{ type: "complete", expression: "{age} < 18" }],
      pages: [
        { elements: [{ type: "text", inputType: "number", name: "age" }] },
        { elements: [{ type: "text", name: "job" }] },
      ],
    };

    // Act & Assert
    expect(answers(definition)).toHaveProperty("job");
  });

  it("answers a form whose only page is a start page", () => {
    // Arrange
    const definition = {
      firstPageIsStartPage: true,
      pages: [{ elements: [{ type: "text", name: "q" }] }],
    };

    // Act & Assert
    expect(answers(definition)).toHaveProperty("q");
  });
});
