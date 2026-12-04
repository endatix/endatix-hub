import { createRef } from "react";
import type ReactQuill from "react-quill-new";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, onTestFinished } from "vitest";
import { UploadableQuill } from "../ui/uploadable-quill";
import { Model } from "survey-core";
import { Survey } from "survey-react-ui";
import { registerRichTextEditorQuestion } from "../ui/rich-text-editor.component";
import { RICH_TEXT_EDITOR_TYPE } from "../ui/rich-text-editor.model";
import { stubResizeObserver } from "@/test/stubs/resize-observer";

/** jsdom has no `Range.prototype.getBoundingClientRect`; Quill measures the selection with it. */
function stubRangeRect() {
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  onTestFinished(() => {
    delete (Range.prototype as Partial<Range>).getBoundingClientRect;
  });
}

it("can open and dismiss formatting on an empty property without writing to the survey", () => {
  // Arrange
  stubResizeObserver();
  registerRichTextEditorQuestion();
  const survey = new Model({ elements: [{ type: RICH_TEXT_EDITOR_TYPE, name: "description" }] });
  let edits = 0;
  survey.onValueChanged.add(() => { edits++; });
  render(<Survey model={survey} />);
  const toggle = screen.getByRole("button", { name: "Formatting options" });

  // Act
  fireEvent.click(toggle);
  const bold = screen.getByRole("button", { name: "Bold" });
  fireEvent.keyDown(bold, { key: "Escape" });

  // Assert
  expect(screen.queryByRole("group", { name: "Text formatting" })).toBeNull();
  expect(document.activeElement?.getAttribute("contenteditable")).toBe("true");
  expect(edits).toBe(0);
  expect(survey.data).toEqual({});
});

it("opens formatting only on request and closes it when another field takes focus", () => {
  // Arrange
  stubRangeRect();
  const title = createRef<ReactQuill>();
  const description = createRef<ReactQuill>();
  render(<><UploadableQuill editorRef={title} /><UploadableQuill editorRef={description} /></>);
  const field = title.current!.getEditor();
  const other = description.current!.getEditor();

  // Act & Assert
  act(() => field.insertText(0, "Field notes", "user"));
  act(() => field.setSelection(0, 5, "silent"));
  expect(screen.queryByRole("group", { name: "Text formatting" })).toBeNull();
  const toggle = screen.getAllByRole("button", { name: "Formatting options" })[0];
  act(() => toggle.focus());
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(toggle.getAttribute("aria-label")).toBe("Formatting options");
  expect(screen.getByRole("group", { name: "Text formatting" })).toBeTruthy();
  expect(field.getText()).toBe("Field notes\n");
  fireEvent.click(screen.getByRole("button", { name: "Bold" }));
  expect(field.root.innerHTML).toBe("<p><strong>Field</strong> notes</p>");
  expect(screen.getByRole("button", { name: "Bold" }).getAttribute("aria-pressed")).toBe("true");
  act(() => other.root.focus());
  expect(screen.queryByRole("group", { name: "Text formatting" })).toBeNull();
});

it("applies a mouse-clicked command when the press blurs to nowhere, as Safari does", () => {
  // Arrange
  stubRangeRect();
  const ref = createRef<ReactQuill>();
  render(<UploadableQuill editorRef={ref} />);
  const editor = ref.current!.getEditor();
  act(() => editor.insertText(0, "Field notes", "user"));
  act(() => editor.setSelection(0, 5, "silent"));
  const toggle = screen.getByRole("button", { name: "Formatting options" });
  act(() => toggle.focus());
  fireEvent.click(toggle);
  const bold = screen.getByRole("button", { name: "Bold" });

  // Act
  const pressAllowed = fireEvent.mouseDown(bold);
  fireEvent.focusOut(document.activeElement!, { relatedTarget: null });
  fireEvent.mouseUp(bold);
  fireEvent.click(bold);

  // Assert
  expect(pressAllowed).toBe(false);
  expect(editor.root.innerHTML).toBe("<p><strong>Field</strong> notes</p>");
  expect(bold.isConnected).toBe(true);
});

it("writes a picked colour once, when the picker commits, not on every drag tick", () => {
  // Arrange
  stubRangeRect();
  const ref = createRef<ReactQuill>();
  const writes: string[] = [];
  render(<UploadableQuill editorRef={ref} onChange={(html, _, source) => { if (source === "user") writes.push(html); }} />);
  const editor = ref.current!.getEditor();
  act(() => editor.insertText(0, "Field notes", "user"));
  act(() => editor.setSelection(0, 5, "silent"));
  fireEvent.click(screen.getByRole("button", { name: "Formatting options" }));
  const color = screen.getByLabelText("Text color", { selector: "input" });
  writes.length = 0;

  // Act
  for (const tick of ["#110000", "#880000", "#ff0000"]) fireEvent.input(color, { target: { value: tick } });
  fireEvent.change(color, { target: { value: "#ff0000" } });

  // Assert
  expect(writes).toEqual(['<p><span style="color: rgb(255, 0, 0);">Field</span>&nbsp;notes</p>']);
});

it("leaves Tab to the browser instead of inserting text", () => {
  // Arrange
  stubRangeRect();
  const ref = createRef<ReactQuill>();
  render(<UploadableQuill editorRef={ref} />);
  const editor = ref.current!.getEditor();
  act(() => editor.insertText(0, "Field notes", "user"));
  act(() => editor.setSelection(5, 0, "silent"));

  // Act
  const traversalAllowed = fireEvent.keyDown(editor.root, { key: "Tab" });

  // Assert
  expect(traversalAllowed).toBe(true);
  expect(editor.getText()).toBe("Field notes\n");
});

it("offers no formatting toggle on a read-only property", () => {
  // Arrange
  stubRangeRect();

  // Act
  render(<UploadableQuill editorRef={createRef<ReactQuill>()} readOnly />);

  // Assert
  expect(screen.queryByRole("button", { name: "Formatting options" })).toBeNull();
});

it("closes the open toolbar when another field takes focus after a blur to nowhere", () => {
  // Arrange
  stubRangeRect();
  const title = createRef<ReactQuill>();
  const description = createRef<ReactQuill>();
  render(<><UploadableQuill editorRef={title} /><UploadableQuill editorRef={description} /></>);
  const toggle = screen.getAllByRole("button", { name: "Formatting options" })[0];
  act(() => toggle.focus());
  fireEvent.click(toggle);

  // Act
  act(() => toggle.blur());
  const openAfterBlur = screen.queryByRole("group", { name: "Text formatting" });
  act(() => description.current!.getEditor().root.focus());

  // Assert
  expect(openAfterBlur).not.toBeNull();
  expect(screen.queryByRole("group", { name: "Text formatting" })).toBeNull();
});

it("keeps focus on the toggle when the keyboard opens formatting, so Tab reaches Bold next", async () => {
  // Arrange
  stubRangeRect();
  const ref = createRef<ReactQuill>();
  // SurveyJS stores unwrapped HTML, so Quill never sees this value as its own and re-applies it on any re-render.
  render(<UploadableQuill editorRef={ref} value="Follow the marked trail" onChange={() => {}} />);
  const editor = ref.current!.getEditor();
  act(() => editor.setSelection(0, 6, "user"));
  const toggle = screen.getByRole("button", { name: "Formatting options" });
  act(() => toggle.focus());

  // Act
  fireEvent.click(toggle);
  await act(() => new Promise(resolve => setTimeout(resolve, 20)));

  // Assert
  expect(document.activeElement).toBe(toggle);
  expect(screen.getByRole("group", { name: "Text formatting" }).contains(screen.getByRole("button", { name: "Bold" }))).toBe(true);
});

it("keeps a colour still being picked when focus leaves for another field", () => {
  // Arrange
  stubRangeRect();
  const ref = createRef<ReactQuill>();
  const other = createRef<ReactQuill>();
  const writes: string[] = [];
  render(<>
    <UploadableQuill editorRef={ref} onChange={(html, _, source) => { if (source === "user") writes.push(html); }} />
    <UploadableQuill editorRef={other} />
  </>);
  const editor = ref.current!.getEditor();
  act(() => editor.insertText(0, "Field notes", "user"));
  act(() => editor.setSelection(0, 5, "silent"));
  fireEvent.click(screen.getAllByRole("button", { name: "Formatting options" })[0]);
  const color = screen.getByLabelText("Text color", { selector: "input" });
  writes.length = 0;

  // Act
  fireEvent.input(color, { target: { value: "#00ff00" } });
  const otherRoot = other.current!.getEditor().root;
  act(() => otherRoot.focus());

  // Assert
  expect(screen.queryByRole("group", { name: "Text formatting" })).toBeNull();
  expect(writes).toEqual(['<p><span style="color: rgb(0, 255, 0);">Field</span>&nbsp;notes</p>']);
  expect(document.activeElement).toBe(otherRoot);
});

it("closes formatting when the author clicks page space that takes no focus", () => {
  // Arrange
  stubRangeRect();
  render(<UploadableQuill editorRef={createRef<ReactQuill>()} />);
  fireEvent.click(screen.getByRole("button", { name: "Formatting options" }));

  // Act
  fireEvent.pointerDown(document.body);
  fireEvent.click(document.body);

  // Assert
  expect(screen.queryByRole("group", { name: "Text formatting" })).toBeNull();
});

it("keeps formatting open until a press on an outside label completes, so the label does not move under it", () => {
  // Arrange
  stubRangeRect();
  render(<><UploadableQuill editorRef={createRef<ReactQuill>()} /><label>Required</label></>);
  fireEvent.click(screen.getByRole("button", { name: "Formatting options" }));
  const label = screen.getByText("Required");

  // Act
  fireEvent.pointerDown(label);
  const openDuringPress = screen.queryByRole("group", { name: "Text formatting" });
  fireEvent.click(label);

  // Assert
  expect(openDuringPress).not.toBeNull();
  expect(screen.queryByRole("group", { name: "Text formatting" })).toBeNull();
});

it("writes nothing when a colour pick returns to the current colour before focus leaves", () => {
  // Arrange
  stubRangeRect();
  const ref = createRef<ReactQuill>();
  const other = createRef<ReactQuill>();
  const writes: string[] = [];
  render(<>
    <UploadableQuill editorRef={ref} onChange={(html, _, source) => { if (source === "user") writes.push(html); }} />
    <UploadableQuill editorRef={other} />
  </>);
  const editor = ref.current!.getEditor();
  act(() => editor.insertText(0, "Field notes", "user"));
  act(() => editor.setSelection(0, 5, "silent"));
  fireEvent.click(screen.getAllByRole("button", { name: "Formatting options" })[0]);
  const color = screen.getByLabelText("Text color", { selector: "input" });
  writes.length = 0;

  // Act
  fireEvent.input(color, { target: { value: "#00ff00" } });
  fireEvent.input(color, { target: { value: "#000000" } });
  act(() => other.current!.getEditor().root.focus());

  // Assert
  expect(writes).toEqual([]);
});

it("keeps formatting open when resetting a colour", () => {
  // Arrange
  stubRangeRect();
  const ref = createRef<ReactQuill>();
  render(<UploadableQuill editorRef={ref} />);
  const editor = ref.current!.getEditor();
  act(() => editor.insertText(0, "Field notes", "user"));
  act(() => editor.setSelection(0, 5, "silent"));
  fireEvent.click(screen.getByRole("button", { name: "Formatting options" }));
  fireEvent.change(screen.getByLabelText("Text color", { selector: "input" }), { target: { value: "#ff0000" } });
  const reset = screen.getByRole("button", { name: "Reset text color" });

  // Act
  fireEvent.click(reset);

  // Assert
  expect(editor.root.innerHTML).toBe("<p>Field notes</p>");
  expect(screen.queryByRole("button", { name: "Reset text color" })).toBeNull();
  expect(screen.getByRole("group", { name: "Text formatting" })).toBeTruthy();
});

it("closes formatting when an outside click stops propagation", () => {
  // Arrange
  stubRangeRect();
  render(<><UploadableQuill editorRef={createRef<ReactQuill>()} /><div onClick={event => event.stopPropagation()}>Canvas</div></>);
  fireEvent.click(screen.getByRole("button", { name: "Formatting options" }));

  // Act
  fireEvent.click(screen.getByText("Canvas"));

  // Assert
  expect(screen.queryByRole("group", { name: "Text formatting" })).toBeNull();
});

it("does not write a pending colour after the editor becomes read-only", () => {
  // Arrange
  stubRangeRect();
  const ref = createRef<ReactQuill>();
  const writes: string[] = [];
  const onChange: ReactQuill.ReactQuillProps["onChange"] = (html, _, source) => {
    if (source === "user") writes.push(html);
  };
  const { rerender } = render(<UploadableQuill editorRef={ref} onChange={onChange} />);
  const editor = ref.current!.getEditor();
  act(() => editor.insertText(0, "Field notes", "user"));
  act(() => editor.setSelection(0, 5, "silent"));
  fireEvent.click(screen.getByRole("button", { name: "Formatting options" }));
  const color = screen.getByLabelText("Text color", { selector: "input" });
  writes.length = 0;

  // Act
  fireEvent.input(color, { target: { value: "#00ff00" } });
  rerender(<UploadableQuill editorRef={ref} onChange={onChange} readOnly />);

  // Assert
  expect(writes).toEqual([]);
  expect(editor.root.innerHTML).toBe("<p>Field notes</p>");
});

it("does not mutate a detached editor when unmounting with a pending colour pick", () => {
  // Arrange
  stubRangeRect();
  const ref = createRef<ReactQuill>();
  const { unmount } = render(<UploadableQuill editorRef={ref} />);
  const editor = ref.current!.getEditor();
  act(() => editor.insertText(0, "Field notes", "user"));
  act(() => editor.setSelection(0, 5, "silent"));
  fireEvent.click(screen.getByRole("button", { name: "Formatting options" }));
  const color = screen.getByLabelText("Text color", { selector: "input" });

  // Act
  fireEvent.input(color, { target: { value: "#00ff00" } });
  unmount();

  // Assert
  expect(editor.root.innerHTML).toBe("<p>Field notes</p>");
});
