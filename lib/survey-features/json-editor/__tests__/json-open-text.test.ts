// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SurveyCreatorModel } from "survey-creator-core";
import {
  HubMonacoJsonEditorModel,
  HubTextareaJsonPlugin,
} from "../hub-json-editor-models";
import { useJsonEditor } from "../use-json-editor.hook";

const KEPT = '{ "title": "Half typed", ';

function creatorWithJsonTab() {
  const creator = new SurveyCreatorModel({ showJSONEditorTab: true });
  creator.addTab({
    name: "json",
    plugin: new HubTextareaJsonPlugin(creator),
  });
  return creator;
}

function register(creator: SurveyCreatorModel) {
  const onState = vi.fn();
  const { result } = renderHook(() =>
    useJsonEditor({ onJsonStateChange: onState }),
  );
  act(() => void result.current.registerJsonEditor(creator));
  return { editor: result.current, onState };
}

describe("opening kept text in the JSON tab", () => {
  it("opens the tab with the text, as an unsaved edit", async () => {
    // Arrange
    const creator = creatorWithJsonTab();
    const { editor } = register(creator);
    const edits = vi.fn();
    editor.onTextEdit(edits);

    // Act
    const opened = await act(async () => editor.openText(creator, KEPT));

    // Assert
    expect(opened).toBe(true);
    expect(creator.activeTab).toBe("json");
    expect(editor.editedText()).toBe(KEPT);
    expect(edits).toHaveBeenCalled();
  });

  it("puts the text into a tab that is already open and unedited", async () => {
    // Arrange
    const creator = creatorWithJsonTab();
    const { editor } = register(creator);
    act(() => void creator.switchTab("json"));

    // Act
    await act(async () => editor.openText(creator, KEPT));

    // Assert
    expect(editor.editedText()).toBe(KEPT);
  });

  it("leaves the tab alone when the text is no longer wanted by the time it opens", async () => {
    // Arrange
    const creator = creatorWithJsonTab();
    const { editor } = register(creator);
    const hold = (_: unknown, event: { allow: boolean }) =>
      (event.allow = false);
    creator.onActiveTabChanging.add(hold);
    let isWanted = true;
    await act(async () => editor.openText(creator, KEPT, () => isWanted));

    // Act
    isWanted = false;
    creator.onActiveTabChanging.remove(hold);
    act(() => void creator.switchTab("json"));

    // Assert
    expect(editor.editedText()).toBeUndefined();
  });

  it("does not replace unsaved text the tab already holds", async () => {
    // Arrange
    const creator = creatorWithJsonTab();
    const { editor } = register(creator);
    await act(async () => editor.openText(creator, '{ "title": "Mine" }'));

    // Act
    const opened = await act(async () => editor.openText(creator, KEPT));

    // Assert
    expect(opened).toBe(false);
    expect(editor.editedText()).toBe('{ "title": "Mine" }');
  });
});

/** The parts of Monaco that Creator's model calls. */
function stubMonaco() {
  let value = "";
  const textModel = {
    getEOL: () => "\n",
    getLineCount: () => 1,
    getLineMaxColumn: () => 1,
    dispose: () => {},
  };
  vi.stubGlobal("monaco", {
    MarkerSeverity: { Error: 8 },
    editor: {
      createModel: () => textModel,
      setModelMarkers: () => {},
      create: () => ({
        getValue: () => value,
        setValue: (text: string) => {
          value = text;
        },
        onDidChangeModelContent: () => ({ dispose: () => {} }),
        getModel: () => textModel,
        focus: () => {},
        dispose: () => {},
      }),
    },
  });
}

describe("kept text and the Monaco editor", () => {
  it("survives the editor starting twice, as React strict mode does", () => {
    // Arrange
    stubMonaco();
    const model = new HubMonacoJsonEditorModel(new SurveyCreatorModel());
    const editor = model as unknown as { init(element: HTMLElement): void };
    model.openText(KEPT);

    // Act
    editor.init(document.createElement("div"));
    editor.init(document.createElement("div"));

    // Assert
    expect(model.text).toBe(KEPT);
  });
});
