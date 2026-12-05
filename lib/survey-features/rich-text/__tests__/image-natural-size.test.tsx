import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SurveyCreatorModel } from "survey-creator-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ChoiceImageSettings } from "../ui/choice-image-settings";
import { createFieldEditor } from "../ui/field-editor";
import { bindImageTransfers } from "../ui/image-transfers";
import { RichTextField } from "../ui/rich-text-field";
import { mountedEditor, paste } from "./field-fixture";

const canonical = "https://storage.test/content/f/1/reef.png";
const file = () => new File(["pixels"], "Reef.png", { type: "image/png" });
const decode = vi.fn(async () => ({ width: 400, height: 330, close: vi.fn() }));

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
  vi.stubGlobal("createImageBitmap", decode);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function uploadingEditor() {
  const element = document.body.appendChild(document.createElement("div"));
  const editor = createFieldEditor({ element, content: "Left Right" });
  editor.commands.setTextSelection(6);
  const unbind = bindImageTransfers(editor, async () => canonical, { publish: () => {} });
  const stop = () => {
    unbind();
    element.remove();
    editor.destroy();
  };
  return { editor, stop };
}

it("records an uploaded image's natural size in the stored markup", async () => {
  // Arrange
  const { editor, stop } = uploadingEditor();

  // Act
  paste(editor, "", [file()]);

  // Assert
  await vi.waitFor(() => expect(editor.getHTML()).toContain('data-natural-size="400x330"'));
  expect(decode).toHaveBeenCalledWith(expect.any(File));
  stop();
});

it("records the natural size of an image pasted from another app", async () => {
  // Arrange
  const { editor, stop } = uploadingEditor();

  // Act
  paste(editor, '<strong>Caption</strong><img src="cid:1">', [file()]);

  // Assert
  await vi.waitFor(() => expect(editor.getHTML()).toMatch(/<img src="https:\/\/storage.test\/content\/f\/1\/reef.png"[^>]* data-natural-size="400x330">/));
  stop();
});

it("stores an upload without a size when the browser cannot decode it", async () => {
  // Arrange
  decode.mockRejectedValueOnce(new DOMException("undecodable"));
  const { editor, stop } = uploadingEditor();

  // Act
  paste(editor, "", [file()]);

  // Assert
  await vi.waitFor(() => expect(editor.getHTML()).toContain(`src="${canonical}"`));
  expect(editor.getHTML()).not.toContain("data-natural-size");
  stop();
});

function field(value: string) {
  const writes: string[] = [];
  render(<ChoiceImageSettings creator={new SurveyCreatorModel({})}>
    <RichTextField value={value} onChange={html => writes.push(html)} />
  </ChoiceImageSettings>);
  const editor = mountedEditor();
  const open = () => fireEvent.click(editor.view.dom.querySelector("img[src]")!);
  return { editor, open, writes };
}

const recorded = `<img src="${canonical}" alt="Reef" data-natural-size="400x330">`;

it("opens a field with a recorded image without changing it", () => {
  // Act
  const { editor, writes } = field(`<p>${recorded} Reef</p>`);

  // Assert
  expect(writes).toEqual([]);
  expect(editor.getHTML()).toContain('data-natural-size="400x330"');
});

it("keeps the record when the author resizes the image in the dialog", () => {
  // Arrange
  const { open, writes } = field(`<p>${recorded} Reef</p>`);
  open();

  // Act
  fireEvent.keyDown(screen.getByRole("button", { name: /^Size presets/ }), { key: "Enter" });
  fireEvent.click(screen.getByRole("menuitemradio", { name: /Small/ }));
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));

  // Assert
  expect(writes.at(-1)).toContain("width:160px");
  expect(writes.at(-1)).toContain('data-natural-size="400x330"');
});

it("records the new size when the author replaces the image's file", async () => {
  // Arrange
  decode.mockResolvedValueOnce({ width: 120, height: 90, close: vi.fn() });
  const { open, writes } = field(`<p>${recorded} Reef</p>`);
  open();
  fireEvent.change(screen.getByLabelText("Replace image file"), { target: { files: [file()] } });

  // Act
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Apply" })); });

  // Assert
  await waitFor(() => expect(writes.at(-1)).toContain('data-natural-size="120x90"'));
});
