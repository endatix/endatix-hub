import { ComponentCollection, SurveyModel } from "survey-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyAnswers,
  dropMisfits,
  hasUploads,
  forgetAnswers,
  keepAgain,
  keepAnswers,
  readAnswers,
} from "../carried-answers";

const FILE = [
  { name: "cv.pdf", type: "application/pdf", content: "https://x" },
];
const survey = (elements: object[], data = {}) => {
  const model = new SurveyModel({ elements });
  model.data = data;
  return model;
};
const carry = (from: SurveyModel, to: SurveyModel) => {
  keepAnswers("42", "me", from);
  const { answers } = readAnswers("42", "me") ?? { answers: {} };
  applyAnswers(to, answers);
  return dropMisfits(to, answers);
};

describe("carried answers", () => {
  beforeEach(() => sessionStorage.clear());

  it("fills in the answers of questions that are still there", () => {
    // Arrange
    const from = survey(
      [
        { type: "text", name: "name" },
        { type: "text", name: "removed" },
        { type: "text", name: "retyped" },
        { type: "text", name: "count" },
        { type: "dropdown", name: "color", choices: ["red", "blue"] },
        { type: "dropdown", name: "size", choices: ["s", "m"] },
      ],
      {
        name: "Ada",
        removed: "x",
        retyped: "x",
        count: "many",
        color: "red",
        size: "m",
      },
    );
    const to = survey([
      { type: "text", name: "name" },
      { type: "comment", name: "retyped" },
      { type: "text", name: "count", inputType: "number" },
      { type: "dropdown", name: "color", choices: ["blue"] },
      { type: "dropdown", name: "size", choices: ["s", "m", "l"] },
    ]);

    // Act
    const isCarried = carry(from, to);

    // Assert
    expect(isCarried).toBe(true);
    expect(to.data).toEqual({ name: "Ada", size: "m" });
  });

  it("keeps an answer whose choices load later", () => {
    // Arrange
    const elements = [
      { type: "dropdown", name: "city", choicesLazyLoadEnabled: true },
    ];
    const to = survey(elements);

    // Act
    carry(survey(elements, { city: "sofia" }), to);

    // Assert
    expect(to.data).toEqual({ city: "sofia" });
  });

  it("leaves out uploads, also in panels and in a matrix's detail rows", () => {
    // Arrange
    const elements = [
      { type: "file", name: "cv" },
      { type: "signaturepad", name: "sign" },
      {
        type: "paneldynamic",
        name: "jobs",
        templateElements: [
          { type: "text", name: "title" },
          { type: "file", name: "proof" },
        ],
      },
      {
        type: "matrixdynamic",
        name: "trips",
        columns: [{ name: "to", cellType: "text" }],
        detailPanelMode: "underRow",
        detailElements: [{ type: "file", name: "ticket" }],
      },
    ];
    const from = survey(elements, {
      cv: FILE,
      sign: "https://x/sign.png",
      jobs: [{ title: "Cook", proof: FILE }],
      trips: [{ to: "Rome", ticket: FILE }],
    });
    const to = survey(elements);

    // Act
    carry(from, to);

    // Assert
    expect(hasUploads(from)).toBe(true);
    expect(hasUploads(to)).toBe(false);
    expect(to.data).toEqual({
      jobs: [{ title: "Cook" }],
      trips: [{ to: "Rome" }],
    });
  });

  it("carries the comment of an answer", () => {
    // Arrange
    const elements = [
      {
        type: "checkbox",
        name: "pets",
        choices: ["cat"],
        showCommentArea: true,
      },
    ];
    const to = survey(elements);

    // Act
    carry(survey(elements, { pets: ["cat"], "pets-Comment": "old" }), to);

    // Assert
    expect(to.data).toEqual({ pets: ["cat"], "pets-Comment": "old" });
  });

  it("carries a comment without an answer, and a question named like an upload elsewhere", () => {
    // Arrange
    const elements = [
      { type: "rating", name: "mood", showCommentArea: true },
      { type: "text", name: "photo" },
      {
        type: "paneldynamic",
        name: "pets",
        templateElements: [{ type: "file", name: "photo" }],
      },
    ];
    const data = { "mood-Comment": "fine", photo: "none" };
    const to = survey(elements);

    // Act
    carry(survey(elements, data), to);

    // Assert
    expect(to.data).toEqual(data);
  });

  it("keeps the rows of a repeating panel or a matrix with the fields name and content", () => {
    // Arrange
    const fields = ["name", "content"];
    const elements = [
      {
        type: "paneldynamic",
        name: "contacts",
        templateElements: fields.map((name) => ({ type: "text", name })),
      },
      {
        type: "paneldynamic",
        name: "teams",
        templateElements: [
          {
            type: "matrixdynamic",
            name: "notes",
            columns: fields.map((name) => ({ name, cellType: "text" })),
          },
        ],
      },
    ];
    const rows = [{ name: "Ada", content: "Call back" }];
    const data = { contacts: rows, teams: [{ notes: rows }] };
    const from = survey(elements, data);
    const to = survey(elements);

    // Act
    carry(from, to);

    // Assert
    expect(to.data).toEqual(data);
    expect(hasUploads(from)).toBe(false);
  });

  it("leaves out a file in a custom question, whose own fields the form does not list", () => {
    // Arrange
    ComponentCollection.Instance.add({
      name: "claim",
      elementsJSON: [
        { type: "text", name: "reason" },
        { type: "file", name: "receipt" },
      ],
    });
    const elements = [
      { type: "claim", name: "claim" },
      {
        type: "paneldynamic",
        name: "claims",
        templateElements: [{ type: "claim", name: "one" }],
      },
    ];
    const claim = { reason: "Late", receipt: FILE };
    const from = survey(elements, { claim, claims: [{ one: claim }] });
    const to = survey(elements);

    // Act
    carry(from, to);
    ComponentCollection.Instance.remove("claim");

    // Assert
    expect(to.data).toEqual({
      claim: { reason: "Late" },
      claims: [{ one: { reason: "Late" } }],
    });
    expect(hasUploads(from)).toBe(true);
  });

  it("keeps the answers until they are forgotten, and only for their form", () => {
    // Arrange
    keepAnswers("42", "me", survey([{ type: "text", name: "a" }], { a: "1" }));

    // Act & Assert
    expect(readAnswers("43", "me")).toBeUndefined();
    expect(readAnswers("42", "me")).toBeDefined();
    expect(readAnswers("42", "me")).toBeDefined();
    forgetAnswers("42");
    expect(readAnswers("42", "me")).toBeUndefined();
  });

  it("forgets the answers when another person comes", () => {
    // Arrange
    keepAnswers("42", "me", survey([{ type: "text", name: "a" }], { a: "1" }));

    // Act & Assert
    expect(readAnswers("42", "other")).toBeUndefined();
    expect(readAnswers("42", "me")).toBeUndefined();
  });

  it("forgets answers that are too old, unless the person asked for them again", () => {
    // Arrange
    vi.useFakeTimers({ toFake: ["Date"] });
    keepAnswers("42", "me", survey([{ type: "text", name: "a" }], { a: "1" }));
    const kept = readAnswers("42", "me")!;
    const afterMinutes = (minutes: number) =>
      vi.setSystemTime(Date.now() + minutes * 60_000);

    // Act
    afterMinutes(9);
    keepAgain("42", kept);
    afterMinutes(9);
    const inTime = readAnswers("42", "me");
    afterMinutes(2);
    const tooLate = readAnswers("42", "me");
    vi.useRealTimers();

    // Assert
    expect(inTime?.answers).toEqual(kept.answers);
    expect(tooLate).toBeUndefined();
    expect(sessionStorage).toHaveLength(0);
  });

  it("keeps the variables with the answers, but not what the survey calculates", () => {
    // Arrange
    const from = new SurveyModel({
      calculatedValues: [{ name: "Total", expression: "{a} + 1" }],
      elements: [{ type: "text", name: "a" }],
    });
    from.setVariable("src", "1");
    from.setValue("a", 2);

    // Act
    keepAnswers("42", "me", from);

    // Assert
    expect(from.getVariable("total")).toBe(3);
    expect(readAnswers("42", "me")?.variables).toEqual({ src: "1" });
  });

  it("starts empty when the browser blocks storage", () => {
    // Arrange
    const blocked = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new DOMException("blocked", "SecurityError");
      });

    // Act
    keepAnswers("42", "me", survey([{ type: "text", name: "a" }], { a: "1" }));
    blocked.mockRestore();

    // Assert
    expect(readAnswers("42", "me")).toBeUndefined();
  });
});
