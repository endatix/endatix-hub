import { render } from "@testing-library/react";
import { Model, type Question } from "survey-core";
import { beforeAll, describe, expect, it } from "vitest";
import { dragCategorizeExtension } from "@/lib/questions/drag-categorize/drag-categorize.extension";
import { syncSingleCarryForwardTarget } from "@/lib/survey-features/carry-forward/use-cases/sync-carry-forward-target";
import AnswerViewer from "../answer-viewer";

const BOLD_LINK_LABEL =
  '<strong>Bold</strong> <a href="https://example.com/terms">terms</a>';
/** An image Hub never loads (plain http), so only its alt text can name it. */
const IMAGE_ONLY_LABEL =
  '<img alt="Sunrise" src="http://cdn.example.com/a.png">';
const NO_ALT_IMAGE_LABEL = '<img src="http://cdn.example.com/b.png">';

const RESPONDENT_VALUES = [
  "<b>x</b>",
  "<img src=x onerror=alert(1)>",
  "<script>alert(1)</script>",
];

function authorQuestion(): Question {
  const model = new Model({
    elements: [
      {
        type: "dragcategorize",
        name: "q",
        choices: [
          { value: "rich", text: BOLD_LINK_LABEL },
          { value: "item_img", text: IMAGE_ONLY_LABEL },
          { value: "item_bare", text: NO_ALT_IMAGE_LABEL },
        ],
        zones: [{ value: "zone_a", text: "<em>Zone A</em>" }],
      },
    ],
  });
  model.data = { q: { zone_a: ["rich", "item_img", "item_bare"] } };
  return model.getQuestionByName("q");
}

/** Items carried forward from a lazy-loaded tagbox: the respondent's own values. */
function carriedQuestion(): Question {
  const model = new Model({
    elements: [
      { type: "tagbox", name: "src", choicesLazyLoadEnabled: true },
      {
        type: "dragcategorize",
        name: "q",
        zones: [{ value: "zone_a", text: "Zone A" }],
        edxCarryForwardEnabled: true,
        edxCarryForwardSources: ["src"],
        edxCarryForwardMode: "selected",
      },
    ],
  });
  model.data = { src: RESPONDENT_VALUES };
  const question = model.getQuestionByName("q");
  syncSingleCarryForwardTarget(model, question as never);
  question.value = { zone_a: RESPONDENT_VALUES };
  return question;
}

describe("drag-categorize answer on Submission Details", () => {
  beforeAll(() => {
    dragCategorizeExtension.onInit?.();
  });

  it("renders the author's item and zone labels as rich text", () => {
    const { container } = render(
      <AnswerViewer forQuestion={authorQuestion()} />,
    );

    expect(container.querySelector("strong")?.textContent).toBe("Bold");
    expect(container.querySelector("a")?.getAttribute("href")).toBe(
      "https://example.com/terms",
    );
    expect(container.querySelector("em")?.textContent).toBe("Zone A");
  });

  it("names an image-only item by its alt text, never its id", () => {
    const { container } = render(
      <AnswerViewer forQuestion={authorQuestion()} />,
    );

    const text = container.textContent ?? "";
    expect(text).toContain("Sunrise");
    expect(text).not.toContain("item_img");
    expect(text).not.toContain("item_bare");
  });

  it("shows carried-forward respondent text literally", () => {
    const { container } = render(
      <AnswerViewer forQuestion={carriedQuestion()} />,
    );

    const badges = [...container.querySelectorAll("[data-slot='badge']")];
    expect(badges.map((badge) => badge.textContent)).toEqual(RESPONDENT_VALUES);
    expect(container.querySelector("b, img, script")).toBeNull();
  });
});
