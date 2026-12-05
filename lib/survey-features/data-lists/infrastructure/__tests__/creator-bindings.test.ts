import type { SurveyInstanceCreatedEvent } from "survey-creator-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bindDataListsToCreator } from "../creator-bindings";
import { bindDataListsToSurvey } from "../survey-bindings";

vi.mock("../survey-bindings", () => ({
  bindDataListsToSurvey: vi.fn(() => () => {}),
}));
vi.mock("../convert-inline-choices-title-actions", () => ({
  bindConvertInlineChoicesTitleActions: () => () => {},
}));
vi.mock("../creator-translation-bindings", () => ({
  bindDataListCreatorTranslations: () => () => {},
}));
vi.mock("../property-grid-lazy-choice-registry", () => ({
  refreshPropertyGridLazyChoices: vi.fn(),
  refreshPropertyGridLazyChoicesForCreator: vi.fn(),
}));
vi.mock("../registry", () => ({ registerDataListGlobals: vi.fn() }));

type InstanceCreatedHandler = (
  sender: unknown,
  options: SurveyInstanceCreatedEvent,
) => void;

function createMockCreator() {
  const handlers: InstanceCreatedHandler[] = [];
  const creator = {
    onAfterPropertyChanged: { add: vi.fn(), remove: vi.fn() },
    onSurveyInstanceCreated: {
      add: vi.fn((handler: InstanceCreatedHandler) => handlers.push(handler)),
      remove: vi.fn(),
    },
    survey: null,
  };
  const createSurvey = (area: string) => {
    const survey = { editingObj: null };
    handlers.forEach((handler) =>
      handler(creator, { survey, area } as never),
    );
    return survey;
  };
  return { creator, createSurvey };
}

describe("bindDataListsToCreator", () => {
  beforeEach(() => {
    vi.mocked(bindDataListsToSurvey).mockClear();
  });

  it.each(["theme-tab", "preview-tab", "designer-tab", "property-grid"])(
    "binds data lists to the %s survey",
    (area) => {
      const { creator, createSurvey } = createMockCreator();
      bindDataListsToCreator(creator as never, {} as never);

      const survey = createSurvey(area);

      expect(bindDataListsToSurvey).toHaveBeenCalledWith(
        survey,
        expect.anything(),
      );
    },
  );

  it("leaves the theme settings grid unbound", () => {
    const { creator, createSurvey } = createMockCreator();
    bindDataListsToCreator(creator as never, {} as never);

    createSurvey("theme-tab:property-grid");

    expect(bindDataListsToSurvey).not.toHaveBeenCalled();
  });
});
