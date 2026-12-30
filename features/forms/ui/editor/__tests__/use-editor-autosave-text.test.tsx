import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SurveyCreatorModel } from "survey-creator-core";
import { Result } from "@/lib/result";
import {
  getJsonModel,
  jsonTabModel,
} from "@/lib/survey-features/json-editor/use-json-editor.hook";
import { readsAsJson } from "@/lib/survey-features/json-editor/long-number-errors";
import type { TextKeeper } from "../../../edit-draft/text-keeper";
import { useEditorAutosave } from "../use-editor-autosave";

vi.mock("@/lib/survey-features/designer/design-survey.context", () => ({
  useSurveyDesigner: () => ({
    isJsonModified: true,
    hasJsonErrors: true,
    setIsJsonModified: vi.fn(),
  }),
}));
vi.mock(
  "@/lib/survey-features/json-editor/use-json-editor.hook",
  async (original) => ({
    ...(await original<object>()),
    getJsonModel: vi.fn(),
    jsonTabModel: vi.fn(),
  }),
);
vi.mock(
  "@/lib/survey-features/json-editor/long-number-errors",
  async (original) => ({
    ...(await original<object>()),
    readsAsJson: vi.fn(),
  }),
);

const tabListeners = new Set<() => void>();
const leftListeners = new Set<(_: unknown, tab: { tabName: string }) => void>();
const eventOf = <T,>(listeners: Set<T>) => ({
  add: (listener: T) => void listeners.add(listener),
  remove: (listener: T) => void listeners.delete(listener),
});
const creator = {
  activeTab: "json",
  onActiveTabChanging: eventOf(tabListeners),
  onActiveTabChanged: eventOf(leftListeners),
} as unknown as SurveyCreatorModel;
const showTab = (tabName: string) =>
  act(() => leftListeners.forEach((listener) => listener(null, { tabName })));
const changeTab = () =>
  act(() => tabListeners.forEach((listener) => listener()));

const refuse = (): Result<never> =>
  Result.validationError("The JSON has errors.");

function setup(text = "{") {
  const listeners = new Set<() => void>();
  let isKept = false;
  const keeper = {
    edited: vi.fn(),
    flush: vi.fn(() => isKept),
    committed: vi.fn(),
    setAside: vi.fn(),
    recording: vi.fn((record: (survey: object) => boolean) => record),
  };
  const [disconnect, record] = [vi.fn(), vi.fn(() => true)];
  const jsonTab = {
    prepareSave: vi.fn(refuse),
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
    saves: jsonTab.prepareSave,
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
    vi.mocked(jsonTabModel).mockReturnValue({} as never);
    vi.mocked(readsAsJson).mockReturnValue(true);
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

  it("is called an error, not a long number, when it does not read as JSON", () => {
    // Arrange
    const { keeper, type } = setup('{ "id": 9007199254740993');
    vi.mocked(readsAsJson).mockReturnValue(false);

    // Act
    type();

    // Assert
    const [, check] = keeper.edited.mock.calls[0];
    expect(check('{ "id": 9007199254740993')).toBe("error");
  });

  it("is saved before the tab is left", () => {
    // Arrange
    const tab = setup("{}");

    // Act
    changeTab();

    // Assert
    expect(tab.saves).toHaveBeenCalled();
  });

  it("is checked by itself once a load has closed the tab", () => {
    // Arrange
    const { keeper, type } = setup();
    type();
    const check = keeper.edited.mock.calls[0][1];
    vi.mocked(jsonTabModel).mockReturnValue(undefined!);
    // What the Creator answers on the canvas.
    vi.mocked(getJsonModel).mockReturnValue(Result.success({}));

    // Act & Assert
    expect(check("{")).toBe("error");
    expect(check('{ "id": 9007199254740993 }')).toBe("number");
    expect(check("{}")).toBeUndefined();
  });

  it("is set aside once the tab is closed, not while it stays", () => {
    // Arrange
    const tab = setup();

    // Act
    showTab("json");
    const whileOpen = tab.keeper.setAside.mock.calls.length;
    showTab("designer");

    // Assert
    expect(whileOpen).toBe(0);
    expect(tab.keeper.setAside).toHaveBeenCalledOnce();
  });

  it("is not saved when the tab is closed to drop it", () => {
    // Arrange
    const tab = setup("{}");
    vi.mocked(jsonTabModel).mockReturnValue(undefined!);

    // Act
    changeTab();

    // Assert
    expect(tab.saves).not.toHaveBeenCalled();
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
