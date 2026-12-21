import { mountedEditor } from "./field-fixture";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QuestionMatrixDynamicModel } from "survey-core";
import { SurveyCreatorModel } from "survey-creator-core";
import { beforeEach, expect, it, vi } from "vitest";
import { stubObjectUrl } from "@/test/stubs/object-url";
import { ChoiceImageSettings } from "../ui/choice-image-settings";
import { ImageUploadContext, StoreImageError, type StoreImage } from "../ui/image-upload-context";
import { RICH_TEXT_EDITOR_TYPE } from "../ui/rich-text-editor.model";
import { RichTextField } from "../ui/rich-text-field";

const source = "https://example.invalid/sample.png";
const imageFile = new File(["sample pixels"], "sample.png", { type: "image/png" });
const french = `<img src="${source}" alt="One"><img src="${source}" width="50" alt="Two"><strong>Légende</strong>`;

beforeEach(stubObjectUrl);
beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
});

function setup(store: StoreImage | null = null, props = { choiceLabel: true, readOnly: false }) {
  const creator = new SurveyCreatorModel({});
  creator.JSON = { locale: "fr", elements: [{
    type: "radiogroup", name: "question", choices: [{ value: "key", text: { default: "Caption", fr: french } }, "Plain"],
  }] };
  render(<ImageUploadContext.Provider value={store}>
    <ChoiceImageSettings creator={creator}>
      <RichTextField {...props} value={french} />
    </ChoiceImageSettings>
  </ImageUploadContext.Provider>);
  creator.selectElement(creator.survey.getQuestionByName("question"));
  const matrix = creator.propertyGrid.getQuestionByName("choices");
  if (!(matrix instanceof QuestionMatrixDynamicModel)) throw new Error("Expected the Choices grid");
  const rowAction = (index: number) => creator.propertyGrid
    .getUpdatedMatrixRowActions(matrix, matrix.visibleRows[index], [])
    .find(action => action.id === "choice-image");
  const openRow = (index: number) => act(() => rowAction(index)?.action?.());
  return { creator, matrix, rowAction, openRow, editor: mountedEditor() };
}

function change(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
}

function upload(file = imageFile) {
  fireEvent.change(screen.getByLabelText(/image file/i), { target: { files: [file] } });
}

function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

it("opens the selected image's settings with Enter without inserting a paragraph", () => {
  // Arrange
  const { editor } = setup();
  let lastImage = 0;
  editor.state.doc.descendants((node, pos) => { if (node.type.name === "image") lastImage = pos; });
  editor.commands.setNodeSelection(lastImage);
  const original = editor.getHTML();

  // Act
  fireEvent.keyDown(editor.view.dom, { key: "Enter" });

  // Assert
  expect(screen.getByLabelText<HTMLInputElement>("Alt text").value).toBe("Two");
  expect(editor.getHTML()).toBe(original);
});

function openImageTools() {
  click("Formatting options");
  click("Image settings");
}

it("opens the selected Tiptap image from the compact choice toolbar and returns focus", async () => {
  // Arrange
  const { editor } = setup();
  let selectedImage = 0;
  editor.state.doc.descendants((node, pos) => { if (node.type.name === "image") selectedImage = pos; });
  editor.commands.setNodeSelection(selectedImage);

  // Act
  openImageTools();

  // Assert
  expect(screen.getByLabelText<HTMLInputElement>("Alt text").value).toBe("Two");
  click("Cancel");
  await waitFor(() => expect(document.activeElement).toBe(editor.view.dom));
  expect(editor.state.selection.from).toBe(selectedImage);
});

it.each([true, false])("keeps only Formatting options visible until requested (choice: %s)", choiceLabel => {
  // Arrange
  setup(null, { choiceLabel, readOnly: false });
  expect(screen.queryByRole("button", { name: "Image settings" })).toBeNull();

  // Act
  click("Formatting options");
  const toolbar = screen.getByRole("group", { name: "Text formatting" });

  // Assert
  expect(toolbar.contains(screen.getByRole("button", { name: "Image settings" }))).toBe(true);
  expect(screen.queryByRole("button", { name: "Insert image" })).toBeNull();
  click("Image settings");
  expect(screen.getByRole("dialog", { name: choiceLabel ? "Choice image settings" : "Image settings" })).toBeTruthy();
});

it("removes only the second French choice occurrence on Apply and restores it in one Creator undo", () => {
  const { creator, openRow } = setup();
  const choices = () => creator.JSON.pages[0].elements[0].choices;
  const before = choices();
  openRow(0);
  fireEvent.click(screen.getByRole("radio", { name: "2. Two" }));
  click("Remove selected image from this field");
  expect(screen.getByRole("status").textContent).toContain("2. Two");
  expect(choices()).toEqual(before);
  click("Cancel");
  expect(choices()).toEqual(before);
  openRow(0);
  fireEvent.click(screen.getByRole("radio", { name: "2. Two" }));
  click("Remove selected image from this field");
  click("Apply");
  expect(choices()[0]).toEqual({value:"key",text:{default:"Caption",fr:`<img src="${source}" alt="One"><strong>Légende</strong>`}});
  creator.undo();
  expect(choices()).toEqual(before);
});

it("shows the last image selected, stages removal reversibly and offers addition after removal", () => {
  const { editor } = setup(null, {choiceLabel:false,readOnly:false});
  editor.commands.setContent(`<img alt="Harbor" src="${source}">`);
  const before = editor.getJSON();
  openImageTools();
  expect(screen.getByRole("radio", {name:"1. Harbor"}).getAttribute("aria-checked")).toBe("true");
  expect(screen.getByRole("button",{name:"Add image"})).toBeTruthy();
  expect(screen.queryByRole("status")).toBeNull();
  click("Remove selected image from this field");
  expect(screen.getByRole("button",{name:"Add image"}).hasAttribute("disabled")).toBe(true);
  click("Keep image");
  expect(screen.getByLabelText<HTMLInputElement>("Alt text").value).toBe("Harbor");
  click("Remove selected image from this field");
  click("Apply");
  expect(editor.view.dom.querySelector<HTMLImageElement>("img[src]")).toBeNull();
  openImageTools();
  expect(screen.queryByRole("radio", { name: /^\d+\. / })).toBeNull();
  expect(screen.queryByRole("button",{name:"Remove selected image from this field"})).toBeNull();
  expect(screen.getByLabelText("New image file")).toBeTruthy();
  click("Cancel");
  editor.commands.undo();
  expect(editor.getJSON()).toEqual(before);
});

it("refuses a staged removal when a concurrent caption edit makes the target stale", () => {
  const { editor } = setup();
  fireEvent.click(editor.view.dom.querySelectorAll<HTMLImageElement>("img[src]")[1]);
  click("Remove selected image from this field");
  editor.commands.insertContentAt(1, "Later ");
  click("Apply");
  expect(screen.getByRole("alert").textContent).toContain("content changed");
  expect(editor.view.dom.querySelectorAll<HTMLImageElement>("img[src]")).toHaveLength(2);
});

it("edits the second French image from the grid without uploading or rewriting the default caption", () => {
  const store = vi.fn<StoreImage>();
  const { creator, openRow } = setup(store);
  openRow(0);
  fireEvent.click(screen.getByRole("radio", {name:"2. Two"}));
  expect(screen.getByLabelText<HTMLInputElement>("Width").value).toBe("50");
  change("Alt text", "Second image");
  change("Width", "240");
  change("Maximum width", "160");
  expect(screen.getByRole("radio", {name:"1. One"}).hasAttribute("disabled")).toBe(true);
  expect(screen.getByRole("status").textContent).toContain("Apply or cancel");
  expect(screen.getByRole("button",{name:"Remove selected image from this field"}).hasAttribute("disabled")).toBe(true);
  click("Apply");
  const choice = creator.JSON.pages[0].elements[0].choices[0];
  expect(choice.value).toBe("key");
  expect(choice.text.default).toBe("Caption");
  expect(choice.text.fr).toContain('alt="One"');
  expect(choice.text.fr).toContain('alt="Second image"');
  expect(choice.text.fr).toContain("<strong>Légende</strong>");
  expect(store).not.toHaveBeenCalled();
});

it("keeps the draft as plain values: no image is built while typing, and a reverted edit is clean", () => {
  const { creator, openRow } = setup();
  openRow(0);
  fireEvent.click(screen.getByRole("radio", {name:"2. Two"}));
  const clone = vi.spyOn(Node.prototype, "cloneNode");
  change("Alt text", "Second image");
  change("Width", "240");
  expect(screen.getByRole("status").textContent).toContain("Apply or cancel");
  change("Alt text", "Two");
  change("Width", "50");
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.getByRole("radio", {name:"1. One"}).hasAttribute("disabled")).toBe(false);
  expect(clone.mock.contexts.filter(node => node instanceof HTMLImageElement)).toHaveLength(0);
  clone.mockRestore();
  change("Alt text", "Second image");
  click("Apply");
  expect(creator.JSON.pages[0].elements[0].choices[0].text.fr).toContain('alt="Second image"');
  openRow(0);
  fireEvent.click(screen.getByRole("radio", {name:"2. Second image"}));
  expect(screen.getByLabelText<HTMLInputElement>("Alt text").value).toBe("Second image");
  expect(screen.getByLabelText<HTMLInputElement>("Width").value).toBe("50");
  expect(screen.queryByRole("status")).toBeNull();
});

it("keeps a plain label while adding an inline image when storage is disabled", async () => {
  const { creator, openRow } = setup();
  openRow(1);
  expect(screen.getByRole("button", { name: "Apply" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByLabelText<HTMLInputElement>("Maximum width").value).toBe("100px");
  upload();
  expect(screen.getByLabelText<HTMLInputElement>("Alt text").value).toBe("sample");
  click("Apply");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const label = creator.JSON.pages[0].elements[0].choices[1].text.fr;
  expect(label).toContain("data:image/png;base64,");
  expect(label).toContain("100px");
  expect(label).toContain("Plain");
});

it("accepts only the image types that paste and drop accept", () => {
  const { openRow } = setup();
  openRow(1);
  const input = screen.getByLabelText<HTMLInputElement>(/image file/i);
  expect(input.accept).toBe("image/png,image/jpeg");
  upload(new File(["<svg/>"], "Vector.svg", { type: "image/svg+xml" }));
  expect(screen.getByRole("button", { name: "Apply" }).hasAttribute("disabled")).toBe(true);
  upload(new File(["pixels"], "Photo.jpg", { type: "image/jpeg" }));
  expect(screen.getByRole("button", { name: "Apply" }).hasAttribute("disabled")).toBe(false);
});

it("keeps a cleared alt decorative across replacement and reopening", async () => {
  const store = vi.fn<StoreImage>().mockResolvedValue("https://example.invalid/replacement.jpg");
  const { editor } = setup(store);
  fireEvent.click(editor.view.dom.querySelector<HTMLImageElement>("img[src]")!);
  change("Alt text", "");
  upload(new File(["pixels"], "Harbor_view.jpg", {type:"image/jpeg"}));
  expect(screen.getByLabelText<HTMLInputElement>("Alt text").value).toBe("");
  click("Apply");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const saved = editor.getHTML();
  editor.commands.setContent(saved);
  const image = editor.view.dom.querySelector<HTMLImageElement>("img[src]")!;
  expect(image.getAttribute("alt")).toBe("");
  fireEvent.click(image);
  expect(screen.getByRole("radio", {name:"1. Harbor view"}).getAttribute("aria-checked")).toBe("true");
  expect(screen.getByLabelText<HTMLInputElement>("Alt text").value).toBe("");
  expect(store).toHaveBeenCalledTimes(1);
});

it("retries a failed replacement from the editor, using only the stored reference", async () => {
  const replacement = "https://example.invalid/new.png";
  const store = vi.fn<StoreImage>().mockRejectedValueOnce(Error()).mockResolvedValue(replacement);
  const { editor } = setup(store);
  fireEvent.click(editor.view.dom.querySelectorAll<HTMLImageElement>("img[src]")[1]);
  upload();
  click("Apply");
  expect((await screen.findByRole("alert")).textContent).toContain("retry");
  expect(editor.view.dom.querySelectorAll<HTMLImageElement>("img[src]")[1].src).toBe(source);
  click("Apply");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const [first, second] = editor.view.dom.querySelectorAll<HTMLImageElement>("img[src]");
  expect(first.src).toBe(source);
  expect(second.src).toBe(replacement);
  expect(editor.getHTML()).toContain('width="50"');
  expect(store).toHaveBeenCalledTimes(2);
});

it("shows a safe store reason verbatim and never raw failure text", async () => {
  const reason = "File was rejected by security scan. Please check the file and try again.";
  const store = vi.fn<StoreImage>()
    .mockRejectedValueOnce(new StoreImageError(reason))
    .mockRejectedValueOnce(new Error("provider body <Code>AccessDenied</Code>"));
  const { editor } = setup(store);
  fireEvent.click(editor.view.dom.querySelectorAll<HTMLImageElement>("img[src]")[1]);
  upload();
  click("Apply");
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(reason));
  click("Apply");
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Could not store the image. Apply again to retry."));
  expect(screen.getByRole("alert").textContent).not.toContain("AccessDenied");
});

it("discards a late upload after the author cancels", async () => {
  const pending = Promise.withResolvers<string>();
  const { editor } = setup(() => pending.promise);
  fireEvent.click(editor.view.dom.querySelector<HTMLImageElement>("img[src]")!);
  upload();
  click("Apply");
  expect(screen.getByRole("button", { name: "Applying…" }).hasAttribute("disabled")).toBe(true);
  click("Cancel");
  await act(async () => pending.resolve("https://example.invalid/new.png"));
  expect(editor.view.dom.querySelectorAll<HTMLImageElement>("img[src]")).toHaveLength(2);
  expect(editor.view.dom.querySelector<HTMLImageElement>("img[src]")?.src).toBe(source);
});

it("uses only the row action for a choice label, while a click selects the exact image", () => {
  const { editor, rowAction } = setup();
  expect(rowAction(0)?.title).toBe("Choice image settings");
  expect(screen.queryByRole("button", { name: "Image settings" })).toBeNull();
  fireEvent.click(editor.view.dom.querySelectorAll<HTMLImageElement>("img[src]")[1]);
  expect(screen.getByLabelText<HTMLInputElement>("Alt text").value).toBe("Two");
});

it("reads a fresh baseline when another image opens while the dialog is mounted", () => {
  const { editor } = setup();
  fireEvent.click(editor.view.dom.querySelectorAll<HTMLImageElement>("img[src]")[1]);
  expect(screen.getByLabelText<HTMLInputElement>("Alt text").value).toBe("Two");
  fireEvent.click(editor.view.dom.querySelectorAll<HTMLImageElement>("img[src]")[0]);
  expect(screen.getByLabelText<HTMLInputElement>("Alt text").value).toBe("One");
});

it("opens field settings by icon and image, preserving an uncapped image when changing its alt", async () => {
  const store = vi.fn<StoreImage>();
  const { editor } = setup(store, { choiceLabel: false, readOnly: false });
  openImageTools();
  expect(screen.getByRole("radio", {name:"1. One"}).getAttribute("aria-checked")).toBe("true");
  click("Add image");
  expect(screen.getByRole("button", { name: "Size presets: Original" })).toBeTruthy();
  screen.getByRole("button", { name: "Cancel" }).focus();
  click("Cancel");
  await waitFor(() => expect(document.activeElement).toBe(editor.view.dom));
  fireEvent.click(editor.view.dom.querySelector<HTMLImageElement>("img[src]")!);
  change("Alt text", "Large image");
  click("Apply");
  const image = editor.view.dom.querySelector<HTMLImageElement>("img[src]")!;
  expect(image.alt).toBe("Large image");
  expect(image.style.maxWidth).toBe("");
  expect(image.getAttribute("src")).toBe(source);
  expect(store).not.toHaveBeenCalled();
});

it.each(["50%", "20rem", "160px"])("reopens a saved %s cap as the value the author entered", cap => {
  const { editor } = setup(null, { choiceLabel: false, readOnly: false });
  fireEvent.click(editor.view.dom.querySelector<HTMLImageElement>("img[src]")!);
  change("Maximum width", cap);
  click("Apply");
  fireEvent.click(editor.view.dom.querySelector<HTMLImageElement>("img[src]")!);
  expect(screen.getByLabelText<HTMLInputElement>("Maximum width").value).toBe(cap);
});

it("offers no image controls in a read-only rich-text field", () => {
  const { editor } = setup(null, { choiceLabel: false, readOnly: true });
  expect(screen.queryByRole("button", { name: "Image settings" })).toBeNull();
  fireEvent.click(editor.view.dom.querySelector<HTMLImageElement>("img[src]")!);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("rejects invalid dimensions and a row that became read-only", () => {
  const { matrix, openRow, rowAction } = setup();
  openRow(0);
  change("Maximum width", "-12");
  expect(screen.getByRole("alert").textContent).toContain("positive size");
  expect(screen.getByRole("button", { name: "Apply" }).hasAttribute("disabled")).toBe(true);
  change("Maximum width", "");
  matrix.readOnly = true;
  click("Apply");
  expect(screen.getByRole("alert").textContent).toContain("content changed");
  click("Cancel");
  expect(rowAction(0)).toBeUndefined();
});

it("omits the choice row image action when the text cell uses the rich-text editor", () => {
  // Arrange
  const { matrix, rowAction } = setup();
  const cell = matrix.visibleRows[0].getQuestionByColumnName("text");
  vi.spyOn(cell, "getType").mockReturnValue(RICH_TEXT_EDITOR_TYPE);

  // Act & Assert
  expect(rowAction(0)).toBeUndefined();
});
