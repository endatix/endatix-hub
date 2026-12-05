// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { SurveyModel } from "survey-core";
import type { SurveyInstanceCreatedEvent } from "survey-creator-core";
import { describe, expect, it, vi } from "vitest";
import { RICH_TEXT_EDITOR_TYPE } from "../ui/rich-text-editor.model";
import { useRichTextEditing } from "../use-rich-text-editing.hook";

type InstanceCreatedHandler = (
  sender: unknown,
  options: SurveyInstanceCreatedEvent,
) => void;

function createMockCreator() {
  const handlers: InstanceCreatedHandler[] = [];
  const creator = {
    toolbox: { removeItem: vi.fn() },
    onSurveyInstanceCreated: {
      add: vi.fn((handler: InstanceCreatedHandler) => handlers.push(handler)),
      remove: vi.fn(),
    },
    survey: null,
  };
  const createSurvey = (area: string) => {
    const survey = new SurveyModel({
      elements: [{ type: "text", name: "q1", title: "**Bold** title" }],
    });
    handlers.forEach((handler) =>
      handler(creator, { survey, area } as SurveyInstanceCreatedEvent),
    );
    return survey;
  };
  return { creator, createSurvey };
}

function renderedTitle(survey: SurveyModel): string {
  return survey.getQuestionByName("q1").locTitle.renderedHtml;
}

describe("useRichTextEditing", () => {
  it("removes rich text editor from toolbox when creator is set", () => {
    const { creator } = createMockCreator();

    renderHook(() => useRichTextEditing(creator as never));

    expect(creator.toolbox.removeItem).toHaveBeenCalledTimes(1);
    expect(creator.toolbox.removeItem).toHaveBeenCalledWith(
      RICH_TEXT_EDITOR_TYPE,
    );
  });

  it("does not call toolbox when creator is null", () => {
    const removeItem = vi.fn();

    renderHook(() => useRichTextEditing(null));

    expect(removeItem).not.toHaveBeenCalled();
  });

  it.each(["preview-tab", "theme-tab"])(
    "renders rich text in the %s survey",
    (area) => {
      const { creator, createSurvey } = createMockCreator();
      renderHook(() => useRichTextEditing(creator as never));

      const survey = createSurvey(area);

      expect(renderedTitle(survey)).toBe("<strong>Bold</strong> title");
    },
  );

  it("stops rendering on live surveys when unmounted, after a Themes rebuild", () => {
    const { creator, createSurvey } = createMockCreator();
    const { unmount } = renderHook(() => useRichTextEditing(creator as never));
    const firstVisit = createSurvey("theme-tab");
    firstVisit.dispose();
    const secondVisit = createSurvey("theme-tab");
    const preview = createSurvey("preview-tab");

    unmount();

    expect(renderedTitle(secondVisit)).toBe("**Bold** title");
    expect(renderedTitle(preview)).toBe("**Bold** title");
  });

  it.each(["property-grid", "theme-tab:property-grid"])(
    "leaves the %s survey as plain text",
    (area) => {
      const { creator, createSurvey } = createMockCreator();
      renderHook(() => useRichTextEditing(creator as never));

      const survey = createSurvey(area);

      expect(renderedTitle(survey)).toBe("**Bold** title");
    },
  );
});
