// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SurveyCreatorModel } from "survey-creator-core";
import { HubTextareaJsonPlugin } from "../hub-json-editor-models";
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
