import { act, fireEvent, render } from "@testing-library/react";
import { Model, SurveyModel, TextMarkdownEvent } from "survey-core";
import { Survey } from "survey-react-ui";
import { expect, it, onTestFinished } from "vitest";
import { RichTextField } from "../ui/rich-text-field";
import { editableHtml } from "../ui/field-source";
import { registerRichTextEditorQuestion } from "../ui/rich-text-editor.component";
import { RICH_TEXT_EDITOR_TYPE } from "../ui/rich-text-editor.model";
import { registerMarkdownRenderer } from "../markdown-renderer";
import { mountedEditor } from "./field-fixture";
import { stubResizeObserver } from "@/test/stubs/resize-observer";

/** jsdom has no layout; ProseMirror measures ranges to scroll the caret into view. */
function stubRangeRects() {
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  onTestFinished(() => {
    delete (Range.prototype as Partial<Range>).getBoundingClientRect;
    delete (Range.prototype as Partial<Range>).getClientRects;
  });
}

/** Types into the field the way an author does: text, then real Enter / Shift+Enter key presses. */
function type(keys: (string | "Enter" | "Shift+Enter")[]) {
  const editor = mountedEditor();
  for (const key of keys) {
    if (key === "Enter" || key === "Shift+Enter") {
      fireEvent.keyDown(editor.view.dom, { key: "Enter", shiftKey: key === "Shift+Enter" });
    } else act(() => { editor.commands.insertContent(key); });
  }
  return editor;
}

function renderField(value?: string) {
  stubRangeRects();
  const writes: string[] = [];
  const view = render(<RichTextField value={value} onChange={html => writes.push(html)} />);
  return { writes, ...view };
}

/** What the designer canvas and the runtime survey show for a stored value. */
function rendered(value: string) {
  const survey = { onTextMarkdown: { add: (handler: (s: SurveyModel, o: TextMarkdownEvent) => void) => { survey.handler = handler; }, remove() {} } } as unknown as SurveyModel & { handler: (s: SurveyModel, o: TextMarkdownEvent) => void };
  registerMarkdownRenderer(survey);
  const options = { text: value, html: "" } as TextMarkdownEvent;
  survey.handler(survey, options);
  return options.html ?? "";
}

it.each([
  { typed: ["One", "Enter", "Two"], stored: "<p>One</p><p>Two</p>" },
  { typed: ["One", "Shift+Enter", "Two"], stored: "One<br />Two" },
  { typed: ["One", "Enter", "Enter", "Enter", "Two"], stored: "<p>One</p><p><br /></p><p><br /></p><p>Two</p>" },
  { typed: ["One", "Enter", "Two", "Shift+Enter", "Shift+Enter", "Three"], stored: "<p>One</p><p>Two<br /><br />Three</p>" },
])("stores every line the author typed: $typed", ({ typed, stored }) => {
  // Arrange
  const { writes } = renderField();

  // Act
  type(typed);

  // Assert
  expect(writes.at(-1)).toBe(stored);
});

it.each([
  "<p>One</p><p>Two</p>",
  "One<br />Two",
  "<p>One</p><p><br /></p><p>Two</p>",
  "<p>One</p><p><br></p><p><br></p><p>Two</p>",
  "<p>One</p><p>Two<br><br>Three</p>",
])("reopens %s with the same lines and writes nothing until the author edits", stored => {
  // Arrange
  const { writes, unmount } = renderField(stored);
  const before = mountedEditor().getJSON();
  unmount();

  // Act
  renderField(stored);

  // Assert
  expect(mountedEditor().getJSON()).toEqual(before);
  expect(writes).toEqual([]);
});

it("opens a Quill value with blank lines as empty lines, and keeps them on the next edit", () => {
  // Arrange
  const quill = "<p>One</p><p><br></p><p>Two</p>";
  const { writes } = renderField(quill);
  const editor = mountedEditor();

  // Act
  const paragraphs = editor.getJSON().content!;
  act(() => { editor.chain().setTextSelection(editor.state.doc.content.size - 1).insertContent("!").run(); });

  // Assert
  expect(paragraphs.map(p => p.content?.length ?? 0)).toEqual([1, 0, 1]);
  expect(writes).toEqual(["<p>One</p><p><br /></p><p>Two!</p>"]);
});

it("keeps Home and End on the current hard-break line", () => {
  // Arrange
  renderField("One<br />Two<br />Three");
  const editor = mountedEditor();
  const breaks: number[] = [];
  editor.state.doc.descendants((node, pos) => { if (node.type.name === "hardBreak") breaks.push(pos); });
  const lineStart = breaks[0] + 1;

  // Act
  act(() => { editor.commands.setTextSelection(lineStart + 1); });
  fireEvent.keyDown(editor.view.dom, { key: "Home" });
  const atHome = editor.state.selection.from;
  act(() => { editor.commands.setTextSelection(lineStart); });
  fireEvent.keyDown(editor.view.dom, { key: "End" });

  // Assert — a hard break is its own line, so Home/End stay with "Two".
  expect(atHome).toBeGreaterThan(breaks[0]);
  expect(editor.state.selection.from).toBeLessThan(breaks[1]);
});

it("still stores a single line as inline HTML (hub#501)", () => {
  // Arrange
  const { writes } = renderField();

  // Act
  type(["Only one line"]);

  // Assert
  expect(writes.at(-1)).toBe("Only one line");
});

it.each([
  ["<p>One</p><p><br></p><p><br></p><p>Two</p>", 2],
  ["One<br>Two", 1],
  ["<p>One</p><p>Two<br><br>Three</p>", 2],
])("shows the stored blank lines and line breaks on the canvas and in the survey: %s", (stored, breaks) => {
  // Act
  const html = rendered(stored);

  // Assert
  expect(html.match(/<br ?\/?>/g)).toHaveLength(breaks);
});

it("does not mark the form dirty when a field with blank lines opens unedited", () => {
  // Arrange
  stubResizeObserver();
  stubRangeRects();
  registerRichTextEditorQuestion();
  const survey = new Model({ elements: [{ type: RICH_TEXT_EDITOR_TYPE, name: "description" }] });
  const stored = "<p>One</p><p><br></p><p>Two<br>Three</p>";
  survey.data = { description: stored };
  let edits = 0;
  survey.onValueChanged.add(() => { edits++; });

  // Act
  render(<Survey model={survey} />);

  // Assert
  expect(edits).toBe(0);
  expect(survey.data.description).toBe(stored);
});

/** Opens a stored value and types one character at its end, the way an author's first edit lands. */
function editAtEnd(stored: string) {
  const { writes } = renderField(stored);
  const editor = mountedEditor();
  act(() => { editor.chain().setTextSelection(editor.state.doc.content.size - 1).insertContent("!").run(); });
  return writes.at(-1) ?? "";
}

const nestedValues = [
  { name: "a list item with bold and an image", stored: '<ul><li><strong>bold</strong> item <img src="https://example.invalid/a.png"></li></ul>', kept: ["<strong>bold</strong>", '<img src="https://example.invalid/a.png"'] },
  { name: "a Quill-authored bold list item", stored: "<ol><li><strong>x</strong></li></ol>", kept: ["<strong>x"] },
  { name: "bold, italic and colour on one word", stored: '<p>One</p><p><strong><em><span style="color: #ff0000">word</span></em></strong></p>', kept: ["<strong>", "<em>", "color:", "word"] },
];

it.each(nestedValues)("keeps $name after the first edit", ({ stored, kept }) => {
  // Act
  const saved = editAtEnd(stored);

  // Assert
  for (const markup of kept) expect(saved).toContain(markup);
});

it.each(nestedValues)("shows $name on the canvas and in the survey", ({ stored, kept }) => {
  // Act
  const html = rendered(stored);

  // Assert
  for (const markup of kept) expect(html).toContain(markup);
});

/** Sends text through the editor's text-input handlers, where Markdown shortcuts run. */
function typeText(editor: ReturnType<typeof mountedEditor>, text: string) {
  const { from, to } = editor.state.selection;
  const handled = editor.view.someProp("handleTextInput", handler => handler(editor.view, from, to, text, () => editor.state.tr.insertText(text, from, to)));
  if (!handled) editor.view.dispatch(editor.state.tr.insertText(text, from, to));
}

it("does not turn --- into a horizontal rule the save would drop", () => {
  // Arrange
  const { writes } = renderField();
  const editor = mountedEditor();

  // Act
  act(() => { editor.commands.insertContent("--"); });
  act(() => { typeText(editor, "-"); typeText(editor, " "); });

  // Assert
  expect(editor.getJSON().content!.map(node => node.type)).not.toContain("horizontalRule");
  expect(writes.at(-1)).toContain("---");
});

it("opens indented source HTML without whitespace paragraphs, and stores none on the next edit", () => {
  // Arrange
  const { writes } = renderField("<p>a</p>\n\n  <p>b</p>");
  const editor = mountedEditor();
  const paragraphs = editor.getJSON().content!.length;
  const writesOnOpen = [...writes];

  // Act
  act(() => { editor.chain().setTextSelection(editor.state.doc.content.size - 1).insertContent("!").run(); });

  // Assert
  expect(paragraphs).toBe(2);
  expect(writesOnOpen).toEqual([]);
  expect(writes).toEqual(["<p>a</p><p>b!</p>"]);
});

it.each([
  { stored: "Line one\nline two", saved: "Line one line two!" },
  { stored: "<p>\n  text one\n  two\n</p>", saved: "text one two !" },
])("opens newlines inside a block as spaces, and stores no line break on the next edit: $stored", ({ stored, saved }) => {
  // Arrange
  const { writes } = renderField(stored);
  const editor = mountedEditor();
  const hardBreaks = JSON.stringify(editor.getJSON()).includes("hardBreak");

  // Act
  act(() => { editor.chain().setTextSelection(editor.state.doc.content.size - 1).insertContent("!").run(); });

  // Assert
  expect(hardBreaks).toBe(false);
  expect(writes.at(-1)).toBe(saved);
});

it("keeps the newlines and indentation inside a code block", () => {
  // Arrange
  renderField("<pre><code>a\n  b</code></pre>");

  // Act
  const block = mountedEditor().state.doc.firstChild!;

  // Assert
  expect(block.type.name).toBe("codeBlock");
  expect(block.textContent).toBe("a\n  b");
});

it("keeps non-breaking spaces after a newline in source text", () => {
  // Act
  renderField("<p>one\n&nbsp;&nbsp;two</p>");

  // Assert
  expect(mountedEditor().getText()).toBe("one \u00a0\u00a0two");
});

it("opens words joined by non-breaking spaces so they wrap, without writing the field", () => {
  // Arrange: the sample forms join every word with U+00A0; the line breaks inside a word without this.
  const stored = "<p>existing\u00a0insurance&nbsp;policy</p><p>&nbsp;&nbsp;indented</p>";

  // Act
  const { writes } = renderField(stored);

  // Assert
  expect(mountedEditor().getText({ blockSeparator: "|" })).toBe("existing insurance policy|\u00a0\u00a0indented");
  expect(writes).toEqual([]);
});

it("opens words joined across inline tags so they wrap", () => {
  // Act
  const { writes } = renderField("<p>existing&nbsp;<strong>insurance</strong>&nbsp;policy</p>");

  // Assert
  expect(mountedEditor().getText()).toBe("existing insurance policy");
  expect(writes).toEqual([]);
});

it.each([
  { name: "literal entity text", stored: "<p>a&amp;nbsp;b</p>", text: "a&nbsp;b" },
  { name: "inline code", stored: "<p>x <code>a&nbsp;b</code> y</p>", text: "x a\u00a0b y" },
  { name: "code block", stored: "<pre><code>a&nbsp;b</code></pre>", text: "a\u00a0b" },
])("opens $name unchanged", ({ stored, text }) => {
  // Act
  const { writes } = renderField(stored);

  // Assert
  expect(mountedEditor().getText()).toBe(text);
  expect(writes).toEqual([]);
});

it.each([
  { stored: "existing&nbsp;<strong>insurance</strong>&nbsp;policy", html: "existing <strong>insurance</strong> policy" },
  { stored: "[link](https://x.com/a&nbsp;b)", html: '<a href="https://x.com/a%C2%A0b" rel="noopener noreferrer" target="_blank">link</a>' },
])("renders $stored with the survey's sanitizer", ({ stored, html }) => {
  expect(rendered(stored)).toBe(html);
});

it("opens a long run of non-breaking-space entities without quadratic work", () => {
  // Arrange
  const stored = `<p>a${"&nbsp;".repeat(200_000)}b</p>`;
  const started = performance.now();

  // Act
  const html = editableHtml(stored);

  // Assert
  expect(html).toContain("a");
  expect(performance.now() - started).toBeLessThan(1_000);
});

it("opens a long run of spaces without quadratic work", () => {
  // Arrange: 200,000 spaces take seconds when each one rescans the run, and milliseconds when not.
  const stored = `<p>a${" ".repeat(200_000)}b</p>`;
  const started = performance.now();

  // Act
  const html = editableHtml(stored);

  // Assert
  expect(html).toContain("a");
  expect(performance.now() - started).toBeLessThan(1_000);
});
