import { mountedEditor } from "./field-fixture";
import { fireEvent, render, screen } from "@testing-library/react";
import { SurveyCreatorModel } from "survey-creator-core";
import { beforeEach, expect, it, vi } from "vitest";
import { ChoiceImageSettings } from "../ui/choice-image-settings";
import { RichTextField } from "../ui/rich-text-field";

const source = "https://example.invalid/map.png";

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
});

function setup(value: string, choiceLabel = false) {
  render(<ChoiceImageSettings creator={new SurveyCreatorModel({})}>
    <RichTextField value={value} choiceLabel={choiceLabel} />
  </ChoiceImageSettings>);
  const editor = mountedEditor();
  const image = () => editor.view.dom.querySelector<HTMLImageElement>("img[src]")!;
  const open = () => fireEvent.click(image());
  return { editor, image, open };
}

const radio = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
const apply = () => fireEvent.click(screen.getByRole("button", { name: "Apply" }));

it("sizes an image with a preset, caps its height, and reopens on that preset", () => {
  // Arrange
  const { image, open } = setup(`<p><img src="${source}" alt="Map"></p>`);
  open();
  expect(radio("Original").checked).toBe(true);

  // Act
  fireEvent.click(radio("Medium"));
  change("Maximum height", "240");
  apply();

  // Assert
  expect(image().style.width).toBe("320px");
  expect(image().style.maxWidth).toBe("100%");
  expect(image().style.maxHeight).toBe("240px");
  expect(image().style.objectFit).toBe("contain");
  open();
  expect(radio("Medium").checked).toBe(true);
  expect(screen.getByLabelText<HTMLInputElement>("Maximum height").value).toBe("240");
});

it("centres an image in a description and reopens on that position", () => {
  // Arrange
  const { image, open } = setup(`<p><img src="${source}" alt="Map"> Trail notes</p>`);
  open();

  // Act
  fireEvent.click(radio("Centre"));
  apply();

  // Assert
  expect(image().style.display).toBe("block");
  open();
  expect(radio("Centre").checked).toBe(true);
});

it("leaves position and link out of a choice label's image settings", () => {
  // Arrange
  const { open } = setup(`<img src="${source}" alt="Map">`, true);

  // Act
  open();

  // Assert
  expect(screen.queryByRole("radiogroup", { name: "Position" })).toBeNull();
  expect(screen.queryByLabelText("Link")).toBeNull();
  expect(screen.getByRole("radiogroup", { name: "Size" })).toBeTruthy();
});

it("marks an image decorative with an empty alt and reopens it as decorative", () => {
  // Arrange
  const { image, open } = setup(`<p><img src="${source}" alt="Map"></p>`);
  open();

  // Act
  fireEvent.click(screen.getByRole("checkbox", { name: /Decorative/ }));
  apply();

  // Assert
  expect(image().getAttribute("alt")).toBe("");
  open();
  expect(screen.getByRole("checkbox", { name: /Decorative/ }).getAttribute("aria-checked")).toBe("true");
  expect(screen.getByLabelText<HTMLInputElement>("Alt text").disabled).toBe(true);
});

it("links an image to an https address, refuses other schemes, and removes the link", () => {
  // Arrange
  const { editor, open } = setup(`<p><img src="${source}" alt="Map"></p>`);
  open();

  // Act & Assert
  change("Link", "http://example.org/trails");
  expect(screen.getByRole("alert").textContent).toContain("https://");
  change("Link", "https://example.org/trails");
  apply();
  expect(editor.getHTML()).toMatch(/<a [^>]*href="https:\/\/example\.org\/trails"[^>]*><img [^>]*alt="Map"/);
  open();
  expect(screen.getByLabelText<HTMLInputElement>("Link").value).toBe("https://example.org/trails");
  change("Link", "");
  apply();
  expect(editor.getHTML()).not.toContain("<a ");
});

it("adds a CSS class only when it is a valid class list", () => {
  // Arrange
  const { image, open } = setup(`<p><img src="${source}" alt="Map"></p>`);
  open();

  // Act & Assert
  change("CSS class", "rounded {bad}");
  expect(screen.getByRole("alert").textContent).toContain("class names");
  change("CSS class", "rounded shadow");
  apply();
  expect(image().getAttribute("class")).toBe("rounded shadow");
});

it("fits the editor's resize frame to a capped choice image and keeps the cap in the stored HTML", () => {
  // Arrange & Act
  const { editor, image } = setup(`<img src="${source}" alt="Map" style="max-width: min(100%, 100px); height: auto;">`, true);

  // Assert
  const frame = image().closest<HTMLElement>("[data-resize-container]")!;
  expect(frame.style.maxWidth).toBe("min(100%, 100px)");
  expect(image().style.maxWidth).toBe("100%");
  expect(editor.getHTML()).toContain("max-width: min(100%, 100px)");
});
