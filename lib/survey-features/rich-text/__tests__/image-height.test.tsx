import { act, render } from "@testing-library/react";
import { expect, it } from "vitest";
import { RichTextField } from "../ui/rich-text-field";
import { createFieldEditor } from "../ui/field-editor";
import { mountedEditor } from "./field-fixture";

function liveImage(html: string) {
  const editor = createFieldEditor({ content: html, element: document.body.appendChild(document.createElement("div")) });
  const image = editor.view.dom.querySelector<HTMLImageElement>("img[src]");
  if (!image) throw new Error("missing image");
  return { editor, image };
}

it("keeps the authored width and height attributes when the author edits text beside the image", () => {
  // Arrange
  const writes: string[] = [];
  render(<RichTextField value='<p>Hi <img width="120" height="90" src="https://example.invalid/a.png"></p>' onChange={html => writes.push(html)} />);
  const editor = mountedEditor();

  // Act
  act(() => { editor.commands.setTextSelection(3); editor.commands.insertContent("!"); });

  // Assert
  const stored = writes.at(-1) ?? "";
  expect(stored).toContain("Hi!");
  expect(stored).toContain('width="120"');
  expect(stored).toContain('height="90"');
});

it("opens an image with only a height attribute at that height", () => {
  // Arrange & Act
  const { editor, image } = liveImage('<img height="90" src="https://example.invalid/a.png">');

  // Assert
  expect(image.style.height).toBe("90px");
  expect(image.style.width).toBe("");
  expect(editor.getHTML()).toContain('height="90"');
});

it("keeps the authored style width beside a lone height attribute", () => {
  // Arrange & Act
  const { image } = liveImage('<img height="90" style="width: 50%;" src="https://example.invalid/a.png">');

  // Assert
  expect(image.style.width).toBe("50%");
  expect(image.style.height).toBe("90px");
});

it("restores a lone authored height after undoing a resize", () => {
  // Arrange
  const { editor, image } = liveImage('<img height="90" src="https://example.invalid/a.png">');
  let pos = 0;
  editor.state.doc.descendants((node, at) => { if (node.type.name === "image") pos = at; });
  editor.chain().setNodeSelection(pos).updateAttributes("image", { width: 180, height: 120 }).run();

  // Act
  editor.commands.undo();

  // Assert
  expect(image.style.width).toBe("");
  expect(image.style.height).toBe("90px");
});

it("keeps height auto when an authored height sits beside a painted width", () => {
  // Arrange & Act
  const { image } = liveImage('<img width="120" height="90" src="https://example.invalid/a.png">');

  // Assert
  expect(image.style.width).toBe("120px");
  expect(image.style.height).toBe("auto");
});
