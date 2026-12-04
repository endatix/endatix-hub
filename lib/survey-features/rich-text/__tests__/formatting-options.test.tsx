import { mountedEditor } from "./field-fixture";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, onTestFinished } from "vitest";
import { RichTextField } from "../ui/rich-text-field";
import { Model } from "survey-core";
import { Survey } from "survey-react-ui";
import { registerRichTextEditorQuestion } from "../ui/rich-text-editor.component";
import { RICH_TEXT_EDITOR_TYPE } from "../ui/rich-text-editor.model";
import { stubResizeObserver } from "@/test/stubs/resize-observer";

/** jsdom has no `Range.prototype.getBoundingClientRect`; ProseMirror measures the selection with it. */
function stubRangeRect() {
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  onTestFinished(() => {
    delete (Range.prototype as Partial<Range>).getBoundingClientRect;
    delete (Range.prototype as Partial<Range>).getClientRects;
  });
}

const toolbar = () => screen.queryByRole("group", { name: "Text formatting" });

/** Renders a field holding "Field notes" with "Field" selected. */
function renderSelected(index = 0) {
  const field = mountedEditor(index);
  act(() => { field.commands.insertContent("Field notes"); });
  act(() => { field.commands.setTextSelection({ from: 1, to: 6 }); });
  return field;
}

it("mounts resize handles for an authored inline image without rewriting the property", () => {
  // Arrange
  stubResizeObserver();
  registerRichTextEditorQuestion();
  const survey = new Model({ elements: [{ type: RICH_TEXT_EDITOR_TYPE, name: "description" }] });
  const authored = "Chart: <img alt='Chart' width='120' src='https://example.invalid/chart.png'> <strong>North</strong>";
  survey.data = { description: authored };
  const changes: string[] = [];
  survey.onValueChanged.add((_, event) => changes.push(event.value));

  // Act
  const { container } = render(<Survey model={survey} />);

  // Assert
  expect(container.querySelector("[data-resize-handle]")).toBeTruthy();
  expect(changes).toEqual([]);
  expect(survey.data.description).toBe(authored);
});

it("saves new dimensions only for the resized occurrence in legacy source", () => {
  // Arrange
  stubResizeObserver();
  registerRichTextEditorQuestion();
  const survey = new Model({ elements: [{ type: RICH_TEXT_EDITOR_TYPE, name: "description" }] });
  const prefix = "<span class='old'>Legend&nbsp;</span><IMG SRC='https://example.invalid/a.png'> · ";
  const suffix = " <strong title='Compass'>North</strong>";
  survey.data = { description: prefix + "<img src='https://example.invalid/a.png' style='width:25%' alt='Map'>" + suffix };
  render(<Survey model={survey} />);
  const editor = mountedEditor();
  let lastImage = 0;
  editor.state.doc.descendants((node, pos) => { if (node.type.name === "image") lastImage = pos; });

  // Act: the official Image resize handle commits with this transaction.
  act(() => { editor.chain().setNodeSelection(lastImage).updateAttributes("image", { width: 180, height: 90 }).run(); });

  // Assert
  expect(survey.data.description).toMatch(/^.*width="180".*$/);
  expect(survey.data.description.startsWith(prefix)).toBe(true);
  expect(survey.data.description.endsWith(suffix)).toBe(true);
  act(() => { editor.commands.undo(); });
  expect(survey.data.description).toBe(prefix + "<img src='https://example.invalid/a.png' style='width:25%' alt='Map'>" + suffix);
});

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
  expect(toolbar()).toBeNull();
  expect(document.activeElement?.getAttribute("contenteditable")).toBe("true");
  expect(edits).toBe(0);
  expect(survey.data).toEqual({});
});

it("opens formatting only on request and closes it when another field takes focus", () => {
  // Arrange
  stubRangeRect();
  render(<><RichTextField /><RichTextField /></>);
  const field = mountedEditor();
  const other = mountedEditor(1);

  // Act & Assert
  act(() => { field.commands.insertContent("Field notes"); });
  act(() => { field.commands.setTextSelection({ from: 1, to: 6 }); });
  expect(toolbar()).toBeNull();
  const toggle = screen.getAllByRole("button", { name: "Formatting options" })[0];
  act(() => toggle.focus());
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(toolbar()).toBeTruthy();
  expect(field.getText()).toBe("Field notes");
  fireEvent.click(screen.getByRole("button", { name: "Bold" }));
  expect(field.getHTML()).toBe("<p><strong>Field</strong> notes</p>");
  expect(screen.getByRole("button", { name: "Bold" }).getAttribute("aria-pressed")).toBe("true");
  act(() => other.view.focus());
  expect(toolbar()).toBeNull();
});

it("formats the last character selected before tabbing directly to the toolbar", () => {
  // Arrange
  render(<RichTextField value="Follow the trail" />);
  const editor = mountedEditor();
  const text = editor.view.dom.querySelector("p")!.firstChild!;
  editor.view.focus();
  document.getSelection()!.setBaseAndExtent(text, 0, text, 6);

  // Act
  fireEvent.keyDown(editor.view.dom, { key: "Tab" });
  fireEvent.click(screen.getByRole("button", { name: "Formatting options" }));
  fireEvent.click(screen.getByRole("button", { name: "Bold" }));

  // Assert
  expect(editor.getHTML()).toBe("<p><strong>Follow</strong> the trail</p>");
});

it("keeps the same Formatting options toggle in place while the toolbar is open", () => {
  // Arrange
  render(<RichTextField value="Notes" />);
  const toggle = screen.getByRole("button", { name: "Formatting options" });

  // Act
  fireEvent.click(toggle);

  // Assert
  expect(screen.getByRole("button", { name: "Formatting options" })).toBe(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(toolbar()!.contains(toggle)).toBe(false);
  fireEvent.click(toggle);
  expect(toolbar()).toBeNull();
  expect(screen.getByRole("button", { name: "Formatting options" })).toBe(toggle);
});

it("clears every mark on the selection and names its shortcut on each style", () => {
  // Arrange
  render(<RichTextField value="<p><strong><em>Notes</em></strong></p>" />);
  const editor = mountedEditor();
  fireEvent.click(screen.getByRole("button", { name: "Formatting options" }));
  act(() => { editor.commands.setTextSelection({ from: 1, to: 6 }); });

  // Act
  fireEvent.click(screen.getByRole("button", { name: "Clear formatting" }));

  // Assert
  expect(editor.getHTML()).toBe("<p>Notes</p>");
  expect(screen.getByRole("button", { name: "Bold" }).getAttribute("aria-keyshortcuts")).toMatch(/^(Meta|Control)\+B$/);
});

it("applies a mouse-clicked command when the press blurs to nowhere, as Safari does", () => {
  // Arrange
  stubRangeRect();
  render(<RichTextField />);
  const editor = renderSelected();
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
  expect(editor.getHTML()).toBe("<p><strong>Field</strong> notes</p>");
  expect(bold.isConnected).toBe(true);
});

it("writes a picked colour once, when the picker commits, not on every drag tick", () => {
  // Arrange
  stubRangeRect();
  const writes: string[] = [];
  render(<RichTextField onChange={html => writes.push(html)} />);
  renderSelected();
  fireEvent.click(screen.getByRole("button", { name: "Formatting options" }));
  const color = screen.getByLabelText("Text color", { selector: "input" });
  writes.length = 0;

  // Act
  for (const tick of ["#110000", "#880000", "#ff0000"]) fireEvent.input(color, { target: { value: tick } });
  fireEvent.change(color, { target: { value: "#ff0000" } });

  // Assert
  expect(writes).toEqual(['<span style="color:rgb(255, 0, 0)">Field</span> notes']);
});

it("leaves Tab to the browser instead of inserting text", () => {
  // Arrange
  stubRangeRect();
  render(<RichTextField />);
  const editor = renderSelected();

  // Act
  const traversalAllowed = fireEvent.keyDown(editor.view.dom, { key: "Tab" });

  // Assert
  expect(traversalAllowed).toBe(true);
  expect(editor.getText()).toBe("Field notes");
});

it("offers no formatting toggle on a read-only property", () => {
  // Arrange
  stubRangeRect();

  // Act
  render(<RichTextField readOnly />);

  // Assert
  expect(screen.queryByRole("button", { name: "Formatting options" })).toBeNull();
});

it("closes the open toolbar when another field takes focus after a blur to nowhere", () => {
  // Arrange
  stubRangeRect();
  render(<><RichTextField /><RichTextField /></>);
  const toggle = screen.getAllByRole("button", { name: "Formatting options" })[0];
  act(() => toggle.focus());
  fireEvent.click(toggle);

  // Act
  act(() => toggle.blur());
  const openAfterBlur = toolbar();
  act(() => mountedEditor(1).view.dom.focus());

  // Assert
  expect(openAfterBlur).not.toBeNull();
  expect(toolbar()).toBeNull();
});

it("keeps focus on the toggle when the keyboard opens formatting, so Tab reaches Bold next", async () => {
  // Arrange
  stubRangeRect();
  render(<RichTextField value="Follow the marked trail" onChange={() => {}} />);
  const editor = mountedEditor();
  act(() => { editor.commands.setTextSelection({ from: 1, to: 7 }); });
  const toggle = screen.getByRole("button", { name: "Formatting options" });
  act(() => toggle.focus());

  // Act
  fireEvent.click(toggle);
  await act(() => new Promise(resolve => setTimeout(resolve, 20)));

  // Assert
  expect(document.activeElement).toBe(toggle);
  expect(toolbar()!.contains(screen.getByRole("button", { name: "Bold" }))).toBe(true);
});

it("keeps a colour still being picked when focus leaves for another field", () => {
  // Arrange
  stubRangeRect();
  const writes: string[] = [];
  render(<><RichTextField onChange={html => writes.push(html)} /><RichTextField /></>);
  renderSelected();
  fireEvent.click(screen.getAllByRole("button", { name: "Formatting options" })[0]);
  const color = screen.getByLabelText("Text color", { selector: "input" });
  writes.length = 0;

  // Act
  fireEvent.input(color, { target: { value: "#00ff00" } });
  const otherRoot = mountedEditor(1).view.dom;
  act(() => otherRoot.focus());

  // Assert
  expect(toolbar()).toBeNull();
  expect(writes).toEqual(['<span style="color:rgb(0, 255, 0)">Field</span> notes']);
  expect(document.activeElement).toBe(otherRoot);
});

it("closes formatting when the author clicks page space that takes no focus", () => {
  // Arrange
  stubRangeRect();
  render(<RichTextField />);
  fireEvent.click(screen.getByRole("button", { name: "Formatting options" }));

  // Act
  fireEvent.pointerDown(document.body);
  fireEvent.click(document.body);

  // Assert
  expect(toolbar()).toBeNull();
});

it("keeps formatting open until a press on an outside label completes, so the label does not move under it", () => {
  // Arrange
  stubRangeRect();
  render(<><RichTextField /><label>Required</label></>);
  fireEvent.click(screen.getByRole("button", { name: "Formatting options" }));
  const label = screen.getByText("Required");

  // Act
  fireEvent.pointerDown(label);
  const openDuringPress = toolbar();
  fireEvent.click(label);

  // Assert
  expect(openDuringPress).not.toBeNull();
  expect(toolbar()).toBeNull();
});

it("writes nothing when a colour pick returns to the current colour before focus leaves", () => {
  // Arrange
  stubRangeRect();
  const writes: string[] = [];
  render(<><RichTextField onChange={html => writes.push(html)} /><RichTextField /></>);
  renderSelected();
  fireEvent.click(screen.getAllByRole("button", { name: "Formatting options" })[0]);
  const color = screen.getByLabelText("Text color", { selector: "input" });
  writes.length = 0;

  // Act
  fireEvent.input(color, { target: { value: "#00ff00" } });
  fireEvent.input(color, { target: { value: "#000000" } });
  act(() => mountedEditor(1).view.dom.focus());

  // Assert
  expect(writes).toEqual([]);
});

it("keeps formatting open when resetting a colour", () => {
  // Arrange
  stubRangeRect();
  render(<RichTextField />);
  const editor = renderSelected();
  fireEvent.click(screen.getByRole("button", { name: "Formatting options" }));
  fireEvent.change(screen.getByLabelText("Text color", { selector: "input" }), { target: { value: "#ff0000" } });
  const reset = screen.getByRole("button", { name: "Reset text color" });

  // Act
  fireEvent.click(reset);

  // Assert
  expect(editor.getHTML()).toBe("<p>Field notes</p>");
  expect(screen.queryByRole("button", { name: "Reset text color" })).toBeNull();
  expect(toolbar()).toBeTruthy();
});

it("closes formatting when an outside click stops propagation", () => {
  // Arrange
  stubRangeRect();
  render(<><RichTextField /><div onClick={event => event.stopPropagation()}>Canvas</div></>);
  fireEvent.click(screen.getByRole("button", { name: "Formatting options" }));

  // Act
  fireEvent.click(screen.getByText("Canvas"));

  // Assert
  expect(toolbar()).toBeNull();
});

it("does not write a pending colour after the editor becomes read-only", () => {
  // Arrange
  stubRangeRect();
  const writes: string[] = [];
  const onChange = (html: string) => { writes.push(html); };
  const { rerender } = render(<RichTextField onChange={onChange} />);
  const editor = renderSelected();
  fireEvent.click(screen.getByRole("button", { name: "Formatting options" }));
  const color = screen.getByLabelText("Text color", { selector: "input" });
  writes.length = 0;

  // Act
  fireEvent.input(color, { target: { value: "#00ff00" } });
  rerender(<RichTextField onChange={onChange} readOnly />);

  // Assert
  expect(writes).toEqual([]);
  expect(JSON.stringify(editor.state.doc.toJSON())).not.toContain("textStyle");
});

it("does not mutate a detached editor when unmounting with a pending colour pick", () => {
  // Arrange
  stubRangeRect();
  const { unmount } = render(<RichTextField />);
  const editor = renderSelected();
  fireEvent.click(screen.getByRole("button", { name: "Formatting options" }));
  const color = screen.getByLabelText("Text color", { selector: "input" });

  // Act
  fireEvent.input(color, { target: { value: "#00ff00" } });
  unmount();

  // Assert
  expect(JSON.stringify(editor.state.doc.toJSON())).not.toContain("textStyle");
});

it("opens the colour picker at the selection's existing colour", () => {
  // Arrange
  stubRangeRect();
  render(<RichTextField value='<p><span style="color: rgb(255, 0, 0)">Field</span> notes</p>' onChange={() => {}} />);
  act(() => { mountedEditor().commands.setTextSelection({ from: 1, to: 6 }); });

  // Act
  fireEvent.click(screen.getByRole("button", { name: "Formatting options" }));

  // Assert
  expect(screen.getByLabelText<HTMLInputElement>("Text color", { selector: "input" }).value).toBe("#ff0000");
});
