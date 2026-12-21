import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SurveyCreatorModel } from "survey-creator-core";
import { beforeEach, expect, it, vi } from "vitest";
import { stubObjectUrl } from "@/test/stubs/object-url";
import { ChoiceImageSettings } from "../ui/choice-image-settings";
import { createFieldEditor } from "../ui/field-editor";
import { bindImageTransfers } from "../ui/image-transfers";
import { RichTextField } from "../ui/rich-text-field";
import { mountedEditor, paste } from "./field-fixture";

const canonical = "https://storage.test/content/f/1/reef.png";
/** A PNG header for a `width` by `height` image: the signature and the IHDR chunk. */
function png(width: number, height: number) {
  const bytes = new DataView(new ArrayBuffer(33));
  [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52].forEach((byte, i) => bytes.setUint8(i, byte));
  bytes.setUint32(16, width);
  bytes.setUint32(20, height);
  return bytes.buffer;
}

/** An XMP APP1 segment, which cameras and editors write after the EXIF one. */
const XMP = [0xff, 0xe1, 0, 31, ...new TextEncoder().encode("http://ns.adobe.com/xap/1.0/\0")];

/** A JPEG header for a `width` by `height` frame, with an EXIF orientation when given (6 is a quarter turn). */
function jpeg(width: number, height: number, { orientation, after = [] }: { orientation?: number; after?: number[] } = {}) {
  const exif = orientation === undefined ? [] : [
    0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0,
    0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0,
  ];
  const frame = [0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0];
  return new Uint8Array([0xff, 0xd8, ...exif, ...after, ...frame, 0xff, 0xd9]).buffer;
}

const file = (bytes: ArrayBuffer = png(400, 330), type = "image/png") => new File([bytes], "Reef.png", { type });
beforeEach(stubObjectUrl);
beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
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

it.each([
  { shown: "a JPEG", bytes: jpeg(640, 360), size: "640x360" },
  { shown: "a photo taken upright (EXIF quarter turn)", bytes: jpeg(4032, 3024, { orientation: 6 }), size: "3024x4032" },
  { shown: "a photo with a plain EXIF orientation", bytes: jpeg(4032, 3024, { orientation: 1 }), size: "4032x3024" },
  { shown: "a photo with XMP after its EXIF", bytes: jpeg(4032, 3024, { orientation: 6, after: XMP }), size: "3024x4032" },
])("records the size $shown shows at", async ({ bytes, size }) => {
  // Arrange
  const { editor, stop } = uploadingEditor();

  // Act
  paste(editor, "", [file(bytes, "image/jpeg")]);

  // Assert
  await vi.waitFor(() => expect(editor.getHTML()).toContain(`data-natural-size="${size}"`));
  stop();
});

it("stores an upload without a size when its header cannot be read", async () => {
  // Arrange
  const { editor, stop } = uploadingEditor();

  // Act
  paste(editor, "", [file(new TextEncoder().encode("not an image").buffer as ArrayBuffer, "image/jpeg")]);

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
  const { open, writes } = field(`<p>${recorded} Reef</p>`);
  open();
  fireEvent.change(screen.getByLabelText("Replace image file"), { target: { files: [file(png(120, 90))] } });

  // Act
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Apply" })); });

  // Assert
  await waitFor(() => expect(writes.at(-1)).toContain('data-natural-size="120x90"'));
});

it("records the size of the bytes storage keeps, when it stores a resized copy", async () => {
  // Arrange
  const element = document.body.appendChild(document.createElement("div"));
  const editor = createFieldEditor({ element, content: "Left Right" });
  editor.commands.setTextSelection(6);
  const resized = png(200, 165);
  const unbind = bindImageTransfers(editor, async (_file, options) => {
    options?.storedBytes?.(resized);
    return canonical;
  }, { publish: () => {} });

  // Act
  paste(editor, "", [file(png(400, 330))]);

  // Assert
  await vi.waitFor(() => expect(editor.getHTML()).toContain('data-natural-size="200x165"'));
  unbind();
  element.remove();
  editor.destroy();
});
