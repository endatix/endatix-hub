import { describe, expect, it, vi } from "vitest";
import { Model } from "survey-core";
import type {
  SurveyCreatorModel,
  SurveyInstanceCreatedEvent,
} from "survey-creator-core";
import {
  bindSurveyToCreatorAreas,
  THEME_SETTINGS_GRID_SURVEY_AREA,
} from "../creator-survey-bindings";

const BOUND_KEY = "__testCreatorSurveyBindingsBound";

function createMockCreator(initialSurvey?: Model) {
  let handler:
    | ((_: unknown, options: SurveyInstanceCreatedEvent) => void)
    | undefined;

  const creator = {
    survey: initialSurvey ?? null,
    onSurveyInstanceCreated: {
      add: vi.fn((fn: typeof handler) => {
        handler = fn;
      }),
      remove: vi.fn(),
    },
  } as unknown as SurveyCreatorModel & Record<string, unknown>;

  return {
    creator,
    emit(area: string, survey: Model) {
      handler?.(null, { area, survey });
    },
  };
}

describe("bindSurveyToCreatorAreas", () => {
  it("binds the designer, Preview and Themes preview surveys, not grids or editor popups", () => {
    const bindSurvey = vi.fn<(survey: Model) => () => void>(() => vi.fn());
    const { creator, emit } = createMockCreator(new Model({ elements: [] }));

    bindSurveyToCreatorAreas(creator, BOUND_KEY, bindSurvey);

    expect(bindSurvey).toHaveBeenCalledTimes(1);
    expect(bindSurvey.mock.calls[0]?.[0]).toBe(creator.survey);

    const previewSurvey = new Model({ elements: [] });
    emit("preview-tab", previewSurvey);
    expect(bindSurvey).toHaveBeenCalledTimes(2);
    expect(bindSurvey.mock.calls[1]?.[0]).toBe(previewSurvey);

    const themeSurvey = new Model({ elements: [] });
    emit("theme-tab", themeSurvey);
    expect(bindSurvey).toHaveBeenCalledTimes(3);
    expect(bindSurvey.mock.calls[2]?.[0]).toBe(themeSurvey);

    emit("property-grid", new Model({ elements: [] }));
    emit(THEME_SETTINGS_GRID_SURVEY_AREA, new Model({ elements: [] }));
    emit("default-value-popup-editor", new Model({ elements: [] }));
    emit("table-values-popup-editor", new Model({ elements: [] }));

    expect(bindSurvey).toHaveBeenCalledTimes(3);
  });

  it("disposes the previous Themes preview binding when Themes builds a new survey", () => {
    const disposeDesigner = vi.fn();
    const disposePreview = vi.fn();
    const disposeFirstTheme = vi.fn();
    const bindSurvey = vi
      .fn()
      .mockReturnValueOnce(disposeDesigner)
      .mockReturnValueOnce(disposePreview)
      .mockReturnValueOnce(disposeFirstTheme)
      .mockReturnValue(vi.fn());
    const { creator, emit } = createMockCreator(new Model({ elements: [] }));

    bindSurveyToCreatorAreas(creator, `${BOUND_KEY}-theme-revisit`, bindSurvey);
    emit("preview-tab", new Model({ elements: [] }));
    emit("theme-tab", new Model({ elements: [] }));
    expect(disposeFirstTheme).not.toHaveBeenCalled();

    emit("theme-tab", new Model({ elements: [] }));

    expect(disposeFirstTheme).toHaveBeenCalledTimes(1);
    expect(disposeDesigner).not.toHaveBeenCalled();
    expect(disposePreview).not.toHaveBeenCalled();
    expect(bindSurvey).toHaveBeenCalledTimes(4);
  });

  it("disposes preview bindings on cleanup", () => {
    const disposeDesigner = vi.fn();
    const disposePreview = vi.fn();
    const bindSurvey = vi
      .fn()
      .mockReturnValueOnce(disposeDesigner)
      .mockReturnValueOnce(disposePreview);
    const { creator, emit } = createMockCreator(new Model({ elements: [] }));

    const cleanup = bindSurveyToCreatorAreas(
      creator,
      `${BOUND_KEY}-cleanup`,
      bindSurvey,
    );
    emit("preview-tab", new Model({ elements: [] }));

    cleanup();

    expect(disposeDesigner).toHaveBeenCalledTimes(1);
    expect(disposePreview).toHaveBeenCalledTimes(1);
    expect(creator.onSurveyInstanceCreated.remove).toHaveBeenCalledTimes(1);
  });
});
