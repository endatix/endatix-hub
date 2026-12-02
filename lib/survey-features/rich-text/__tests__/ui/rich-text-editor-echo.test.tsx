// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { Model } from "survey-core";
import { afterEach, expect, it } from "vitest";
import "../../ui/rich-text-editor.model";
import { RICH_TEXT_EDITOR_TYPE } from "../../ui/rich-text-editor.model";
import { RichTextEditorComponent } from "../../ui/rich-text-editor.component";

const boundingClientRect = Range.prototype.getBoundingClientRect;
afterEach(() => {
  Range.prototype.getBoundingClientRect = boundingClientRect;
});

function renderEditor() {
  // jsdom provides DOM ranges but has no layout for Quill's focus scrolling.
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  const survey = new Model({ elements: [{ type: RICH_TEXT_EDITOR_TYPE, name: "notes" }] });
  const question = survey.getQuestionByName("notes");
  const ref = { current: null as RichTextEditorComponent | null };
  render(<RichTextEditorComponent ref={ref} question={question} creator={survey} />);
  return { question, editor: ref.current!.quillRef.current!.getEditor() };
}

it("keeps the author's caret and undo history when the stored value echoes back", async () => {
  // Arrange
  const { question, editor } = renderEditor();

  // Act: type, then place the caret before the echo has settled.
  act(() => {
    editor.insertText(0, "Hello", "user");
    editor.setSelection(5, 0, "user");
  });
  editor.history.cutoff();
  act(() => {
    editor.insertText(5, " world", "user");
    editor.setSelection(11, 0, "user");
  });
  act(() => editor.setSelection(0, 0, "user"));
  await act(() => new Promise(resolve => setTimeout(resolve, 10)));

  // Assert
  expect(question.value).toBe("Hello world");
  expect(editor.getSelection()).toEqual({ index: 0, length: 0 });
  act(() => editor.history.undo());
  expect(editor.getText()).toBe("Hello\n");
  act(() => editor.history.undo());
  expect(editor.getText()).toBe("\n");
});
