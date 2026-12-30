import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SurveyCreatorModel } from "survey-creator-core";
import { Result } from "@/lib/result";
import { getJsonModel } from "@/lib/survey-features/json-editor/use-json-editor.hook";
import type { TextKeeper } from "../../../edit-draft/text-keeper";
import { useEditorAutosave } from "../use-editor-autosave";

vi.mock("@/lib/survey-features/designer/design-survey.context", () => ({
  useSurveyDesigner: () => ({
    isJsonModified: true,
    hasJsonErrors: true,
    setIsJsonModified: vi.fn(),
  }),
}));
vi.mock("@/lib/survey-features/json-editor/use-json-editor.hook", () => ({
  getJsonModel: vi.fn(),
}));

const creator = {} as SurveyCreatorModel;

function setup(text = "{") {
  const listeners = new Set<() => void>();
  let isKept = false;
  const keeper = {
    edited: vi.fn(),
    flush: vi.fn(() => isKept),
    committed: vi.fn(),
    recording: vi.fn((record: (survey: object) => boolean) => record),
  };
  const disconnect = vi.fn();
  const record = vi.fn(() => true);
  const jsonTab = {
    prepareSave: (): Result<never> =>
      Result.validationError("The JSON has errors."),
    hasEditedText: () => true,
    editedText: () => text,
    onTextEdit: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    isPaused: false,
  };
  const autosave = {
    connect: () => disconnect,
    record,
    reportText: vi.fn(),
    keptText: keeper as unknown as TextKeeper,
  };
  const view = renderHook(() => useEditorAutosave(creator, autosave, jsonTab));
  return {
    keeper,
    record,
    disconnect,
    view,
    type: () => act(() => listeners.forEach((listener) => listener())),
    keep: () => {
      isKept = true;
    },
  };
}

describe("the JSON tab's text while the designer is open", () => {
  beforeEach(() => {
    vi.mocked(getJsonModel).mockReturnValue(
      Result.validationError("The JSON has errors."),
    );
  });

  it("is handed to the keeper with a check of why it cannot be saved", () => {
    // Arrange
    const { keeper, type } = setup('{ "id": 9007199254740993 }');

    // Act
    type();

    // Assert
    const [text, check] = keeper.edited.mock.calls[0];
    expect(text).toBe('{ "id": 9007199254740993 }');
    expect(check(text)).toBe("number");
    expect(check("{")).toBe("error");
    vi.mocked(getJsonModel).mockReturnValue(Result.success({}));
    expect(check("{}")).toBeUndefined();
  });

  it("is stored when the page is hidden or closed", () => {
    // Arrange
    const { keeper } = setup();

    // Act
    window.dispatchEvent(new Event("pagehide"));

    // Assert
    expect(keeper.flush).toHaveBeenCalled();
  });

  it("is not called lost when the designer closes with it kept", () => {
    // Arrange
    const { disconnect, view, keep } = setup();
    keep();

    // Act
    view.unmount();

    // Assert
    expect(disconnect).toHaveBeenCalledWith(false);
  });

  it("is called lost when the device could not keep it", () => {
    // Arrange
    const { disconnect, view } = setup();

    // Act
    view.unmount();

    // Assert
    expect(disconnect).toHaveBeenCalledWith(true);
  });

  it("is recorded through the keeper and reported as handed over", () => {
    // Arrange
    const tab = setup("{}");
    const payload = { title: "New" };
    const save = renderHook(() =>
      useEditorAutosave(
        null,
        {
          record: tab.record,
          keptText: tab.keeper as unknown as TextKeeper,
        },
        {
          prepareSave: () =>
            Result.success({ payload, acknowledge: () => true }),
          hasEditedText: () => true,
          editedText: () => "{}",
          onTextEdit: () => () => {},
          isPaused: false,
        },
      ),
    );

    // Act
    act(() => void save.result.current());

    // Assert
    expect(tab.keeper.recording).toHaveBeenCalledWith(tab.record);
    expect(tab.record).toHaveBeenCalledWith(payload);
    expect(tab.keeper.committed).toHaveBeenCalled();
  });
});
