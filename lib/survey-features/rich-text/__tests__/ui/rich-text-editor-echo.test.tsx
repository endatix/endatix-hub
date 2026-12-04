// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { Model } from "survey-core";
import { afterEach, expect, it } from "vitest";
import "../../ui/rich-text-editor.model";
import { RICH_TEXT_EDITOR_TYPE } from "../../ui/rich-text-editor.model";
import { RichTextEditorComponent } from "../../ui/rich-text-editor.component";
import { mountedEditor } from "../field-fixture";

const boundingClientRect = Range.prototype.getBoundingClientRect;
const clientRects = Range.prototype.getClientRects;
afterEach(() => {
  Range.prototype.getBoundingClientRect = boundingClientRect;
  Range.prototype.getClientRects = clientRects;
});

function renderEditor() {
  // jsdom provides DOM ranges but has no layout for ProseMirror's scrolling.
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  const survey = new Model({ elements: [{ type: RICH_TEXT_EDITOR_TYPE, name: "notes" }] });
  const question = survey.getQuestionByName("notes");
  render(<RichTextEditorComponent question={question} creator={survey} />);
  return { question, editor: mountedEditor() };
}

it("keeps the author's caret and undo history when the stored value echoes back", async () => {
  // Arrange
  const { question, editor } = renderEditor();

  // Act
  act(() => { editor.chain().insertContent("Hello").setTextSelection(6).run(); });
  await act(() => new Promise(resolve => setTimeout(resolve, 600)));
  act(() => { editor.chain().insertContent(" world").setTextSelection(12).run(); });
  act(() => { editor.commands.setTextSelection(1); });
  await act(() => new Promise(resolve => setTimeout(resolve, 10)));

  // Assert
  expect(question.value).toBe("Hello world");
  expect(editor.state.selection.from).toBe(1);
  act(() => { editor.commands.undo(); });
  expect(editor.getText()).toBe("Hello");
  act(() => { editor.commands.undo(); });
  expect(editor.getText()).toBe("");
});
