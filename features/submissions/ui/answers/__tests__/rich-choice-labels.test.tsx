import { render } from "@testing-library/react";
import type {
  QuestionDropdownModel,
  QuestionMatrixDropdownModel,
  QuestionTagboxModel,
} from "survey-core";
import { describe, expect, it } from "vitest";
import BooleanAnswer from "../boolean-answer";
import CheckboxAnswer from "../checkbox-answer";
import DropdownAnswer from "../dropdown-answer";
import MatrixAnswer from "../matrix-answer";
import MatrixDropdownAnswer from "../matrixdropdown-answer";
import RadioGroupAnswer from "../radiogroup-answer";
import RankingAnswer from "../ranking-answer";
import RatingAnswer from "../rating-answer";
import TagBoxAnswer from "../tagbox-answer";
import {
  DROPPED_IMAGE_LABEL,
  EMBEDDED_IMAGE_LABEL,
  ISSUE_LABEL,
  questionIn,
} from "./choice-labels.fixtures";

const choices = [
  { value: "rich", text: ISSUE_LABEL },
  { value: "img", text: EMBEDDED_IMAGE_LABEL },
  { value: "gone", text: DROPPED_IMAGE_LABEL },
];

type Case = {
  name: string;
  render: (picked: string) => ReturnType<typeof render>;
  /** What the dropped-image label reads as: the choice value. */
  fallback?: string;
  /** Where the label sits, when the rest of the answer could also show the fallback. */
  label?: (container: HTMLElement) => Element | null;
};

const cases: Case[] = [
  {
    name: "radiogroup",
    render: (picked) =>
      render(
        <RadioGroupAnswer
          question={questionIn({ type: "radiogroup", choices }, picked)}
        />,
      ),
  },
  {
    name: "checkbox",
    render: (picked) =>
      render(
        <CheckboxAnswer
          question={
            questionIn({ type: "checkbox", choices }, [picked]) as never
          }
        />,
      ),
  },
  {
    name: "dropdown",
    render: (picked) =>
      render(
        <DropdownAnswer
          question={
            questionIn(
              { type: "dropdown", choices },
              picked,
            ) as QuestionDropdownModel
          }
        />,
      ),
  },
  {
    name: "tagbox",
    render: (picked) =>
      render(
        <TagBoxAnswer
          question={
            questionIn({ type: "tagbox", choices }, [
              picked,
            ]) as QuestionTagboxModel
          }
        />,
      ),
  },
  {
    name: "ranking",
    render: (picked) =>
      render(
        <RankingAnswer
          question={questionIn({ type: "ranking", choices }, [
            picked,
            ...choices.map((c) => c.value).filter((v) => v !== picked),
          ])}
        />,
      ),
  },
  {
    name: "matrix column",
    render: (picked) =>
      render(
        <MatrixAnswer
          question={
            questionIn(
              { type: "matrix", rows: ["Row"], columns: choices },
              { Row: picked },
            ) as never
          }
        />,
      ),
  },
  {
    name: "rating label",
    render: (picked) =>
      render(
        <RatingAnswer
          question={questionIn(
            {
              type: "rating",
              rateValues: choices.map((c, i) => ({
                value: i + 1,
                text: c.text,
              })),
            },
            choices.findIndex((c) => c.value === picked) + 1,
          )}
        />,
      ),
    fallback: "3",
    label: (container) =>
      container.querySelector("p")?.previousElementSibling ?? null,
  },
];

describe.each(cases)(
  "$name answer with a rich choice label",
  ({ render: renderPicked, fallback = "gone", label = (c) => c }) => {
    it("keeps the label's formatting and shows no markup", () => {
      // Act
      const { container } = renderPicked("rich");

      // Assert
      expect(container.querySelector("strong em")?.textContent).toBe("Donde");
      expect(container.textContent).toContain("Donde esta la cucaracha");
      expect(container.textContent).not.toMatch(/<|&lt;|&amp;/);
      expect(container.querySelector("strong")?.closest("p")).toBeNull();
    });

    it("shows an embedded image label as the image", () => {
      // Act
      const { container } = renderPicked("img");

      // Assert
      expect(
        container.querySelector('img[src^="data:image/png"]'),
      ).not.toBeNull();
    });

    it("shows text instead of a blank when the label's image cannot load", () => {
      // Act
      const { container } = renderPicked("gone");

      // Assert
      expect(container.querySelector('img[src^="http"]')).toBeNull();
      expect(container.textContent).not.toMatch(/<|http/);
      expect(label(container)?.textContent).toContain(fallback);
    });
  },
);

describe("matrix answer row labels", () => {
  it("renders a rich row label", () => {
    // Arrange
    const question = questionIn(
      {
        type: "matrix",
        rows: [{ value: "r", text: ISSUE_LABEL }],
        columns: ["Yes"],
      },
      { r: "Yes" },
    );

    // Act
    const { container } = render(<MatrixAnswer question={question as never} />);

    // Assert
    expect(container.querySelector("strong em")?.textContent).toBe("Donde");
  });
});

describe("matrix dropdown answer titles", () => {
  it("renders rich column and row titles", () => {
    // Arrange
    const question = questionIn(
      {
        type: "matrixdropdown",
        columns: [
          { name: "c", title: "<b>Size</b>", cellType: "dropdown", choices },
        ],
        rows: [{ value: "r", text: ISSUE_LABEL }],
      },
      { r: { c: "rich" } },
    ) as QuestionMatrixDropdownModel;

    // Act
    const { container } = render(<MatrixDropdownAnswer question={question} />);

    // Assert
    const headers = container.querySelector("thead");
    expect(headers?.querySelector("b")?.textContent).toBe("Size");
    expect(container.querySelector("tbody strong em")?.textContent).toBe(
      "Donde",
    );
    expect(container.textContent).not.toMatch(/<|&lt;/);
  });
});

describe("boolean answer labels", () => {
  it("shows HTML labels as text, never as markup", () => {
    // Arrange
    const question = questionIn(
      {
        type: "boolean",
        labelTrue: "<b>Yes</b> &amp; on",
        labelFalse: "<i>No</i>",
      },
      true,
    );

    // Act
    const { container } = render(
      <BooleanAnswer question={question as never} />,
    );

    // Assert
    expect(container.textContent).toBe("NoYes & on");
  });
});
