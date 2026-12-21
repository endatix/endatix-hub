import { mountedEditor, rendered } from "./field-fixture";
import { fireEvent, render, screen } from "@testing-library/react";
import { SurveyCreatorModel } from "survey-creator-core";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { stubObjectUrl } from "@/test/stubs/object-url";
import { ChoiceImageSettings } from "../ui/choice-image-settings";
import { RichTextField } from "../ui/rich-text-field";

const source = "https://example.invalid/map.png";

beforeEach(stubObjectUrl);
beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
});

function setup(value: string, choiceLabel = false) {
  const writes: string[] = [];
  render(<ChoiceImageSettings creator={new SurveyCreatorModel({})}>
    <RichTextField value={value} choiceLabel={choiceLabel} onChange={html => writes.push(html)} />
  </ChoiceImageSettings>);
  const editor = mountedEditor();
  const image = () => editor.view.dom.querySelector<HTMLImageElement>("img[src]")!;
  const open = () => fireEvent.click(image());
  return { editor, image, open, writes };
}

const radio = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });
const presets = (name: string) => screen.getByRole("button", { name: `Size presets: ${name}` });
function pickPreset(label: RegExp) {
  fireEvent.keyDown(screen.getByRole("button", { name: /^Size presets/ }), { key: "Enter" });
  fireEvent.click(screen.getByRole("menuitemradio", { name: label }));
}
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
const apply = () => fireEvent.click(screen.getByRole("button", { name: "Apply" }));

it("sizes an image with a preset, caps its height, and reopens on that preset", () => {
  // Arrange
  const { image, open } = setup(`<p><img src="${source}" alt="Map"></p>`);
  open();
  expect(presets("Original")).toBeTruthy();

  // Act
  pickPreset(/^Medium · 320 px$/);
  change("Maximum height", "240");
  apply();

  // Assert
  expect(image().style.width).toBe("320px");
  expect(image().style.maxWidth).toBe("100%");
  expect(image().style.maxHeight).toBe("240px");
  expect(image().style.objectFit).toBe("contain");
  open();
  expect(presets("Medium")).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>("Width").value).toBe("320px");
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
  expect(screen.getByRole("group", { name: "Size" })).toBeTruthy();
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

it.each([
  `<a href="mailto:maps@example.org" title="Ask for a map" class="cta"><img src="${source}" alt="Map"></a>`,
  `<a href="https://example.org/trails" title="Trails"><img src="${source}" alt="Map"></a> and trail notes`,
])("keeps an untouched link and its attributes when only the alt text changes: %s", stored => {
  // Arrange
  const { editor, open, writes } = setup(stored);
  expect(editor.getHTML()).toContain("<a ");
  open();

  // Act
  change("Alt text", "Trail map");

  // Assert
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("button", { name: "Apply" }).hasAttribute("disabled")).toBe(false);
  apply();
  expect(writes.at(-1)).toBe(stored.replace('alt="Map">', 'alt="Trail map" />'));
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

it("replaces an image by dropping a file on the dialog, and Keep current undoes it", () => {
  // Arrange
  const { open } = setup(`<p><img src="${source}" alt="Map"></p>`);
  open();
  const body = screen.getByRole("dialog").querySelector(".overflow-y-auto")!;
  const file = new File(["png"], "harbor-view.png", { type: "image/png" });

  // Act
  fireEvent.dragOver(body, { dataTransfer: { files: [file] } });
  const overlay = screen.getByText("Drop to replace the image");
  fireEvent.drop(body, { dataTransfer: { files: [file] } });

  // Assert
  expect(overlay.isConnected).toBe(false);
  expect(screen.getByText("harbor-view.png")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Apply" }).hasAttribute("disabled")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Keep current" }));
  expect(screen.queryByText("harbor-view.png")).toBeNull();
  expect(screen.getByRole("button", { name: "Replace image" })).toBeTruthy();
});

it("explains what a decorative image is, to sighted and screen-reader users alike", () => {
  // Arrange
  const { open } = setup(`<p><img src="${source}" alt="Map"></p>`);

  // Act
  open();

  // Assert
  const checkbox = screen.getByRole("checkbox", { name: "Decorative image" });
  expect(document.getElementById(checkbox.getAttribute("aria-describedby")!)?.textContent).toMatch(/screen readers skip it/);
  expect(screen.getByRole("button", { name: "What is a decorative image?" })).toBeTruthy();
});

it("keeps Advanced open while the author clears the CSS class", () => {
  // Arrange
  const { open } = setup(`<p><img src="${source}" alt="Map" class="rounded"></p>`);
  open();
  const advanced = screen.getByLabelText("CSS class").closest("details")!;
  expect(advanced.hasAttribute("open")).toBe(true);

  // Act
  change("CSS class", "");

  // Assert
  expect(advanced.hasAttribute("open")).toBe(true);
});

function respondentImage(stored: string) {
  const template = document.createElement("template");
  template.innerHTML = rendered(stored);
  return template.content.querySelector("img")!;
}

it.each([
  { setting: "width preset", act: () => pickPreset(/^Medium · 320 px$/), shown: (img: HTMLImageElement) => img.style.width === "320px" && img.style.maxWidth === "100%" },
  { setting: "maximum width", act: () => change("Maximum width", "200"), shown: (img: HTMLImageElement) => img.style.maxWidth === "min(100%, 200px)" },
  { setting: "maximum height", act: () => change("Maximum height", "240"), shown: (img: HTMLImageElement) => img.style.maxHeight === "240px" && img.style.objectFit === "contain" },
  { setting: "left", act: () => fireEvent.click(radio("Left")), shown: (img: HTMLImageElement) => img.style.float === "left" && img.style.marginInline === "0px 0.75em" },
  { setting: "centre", act: () => fireEvent.click(radio("Centre")), shown: (img: HTMLImageElement) => img.style.display === "block" && img.style.marginInline === "auto" },
  { setting: "right", act: () => fireEvent.click(radio("Right")), shown: (img: HTMLImageElement) => img.style.float === "right" && img.style.marginInline === "0.75em 0px" },
  { setting: "class", act: () => change("CSS class", "rounded shadow"), shown: (img: HTMLImageElement) => img.className === "rounded shadow" },
  { setting: "link", act: () => change("Link", "https://example.org/trails"), shown: (img: HTMLImageElement) => img.closest("a")?.getAttribute("href") === "https://example.org/trails" },
  { setting: "decorative", act: () => fireEvent.click(screen.getByRole("checkbox", { name: /Decorative/ })), shown: (img: HTMLImageElement) => img.getAttribute("alt") === "" },
])("stores the $setting and shows it to respondents", ({ act, shown }) => {
  // Arrange
  const { open, writes } = setup(`<p><img src="${source}" alt="Map"> Trail notes</p>`);
  open();

  // Act
  act();
  apply();

  // Assert
  const stored = writes.at(-1)!;
  expect(stored).toBeTruthy();
  const image = respondentImage(stored);
  expect(image.getAttribute("src")).toBe(source);
  expect(shown(image), rendered(stored)).toBe(true);
});

it("previews a file chosen for a new image, with its size", () => {
  // Arrange
  const { createObjectURL, revokeObjectURL } = URL;
  Object.assign(URL, { createObjectURL: vi.fn(() => "blob:new-image"), revokeObjectURL: vi.fn() });
  onTestFinished(() => { Object.assign(URL, { createObjectURL, revokeObjectURL }); });
  const { open } = setup(`<p><img src="${source}" alt="Map"></p>`);
  open();
  fireEvent.click(screen.getByRole("button", { name: "Add image" }));
  const file = new File(["x".repeat(12_000)], "harbor-view.png", { type: "image/png" });

  // Act
  fireEvent.change(screen.getByLabelText("New image file"), { target: { files: [file] } });

  // Assert
  const preview = screen.getByText("harbor-view.png").closest("div")!.querySelector<HTMLElement>("[data-image-preview]");
  expect(preview?.style.backgroundImage).toContain("blob:new-image");
  expect(screen.getByText("12 KB")).toBeTruthy();
  expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
});

const png = () => new File(["png"], "harbor-view.png", { type: "image/png" });
const drop = (on: Element, file: File) => fireEvent.drop(on, { dataTransfer: { files: [file], types: ["Files"] } });

it("takes a file dropped anywhere on the dialog, the title included", () => {
  // Arrange
  const { open } = setup(`<p><img src="${source}" alt="Map"></p>`);
  open();
  const title = screen.getByRole("heading", { name: "Image settings" });

  // Act
  fireEvent.dragOver(title, { dataTransfer: { files: [], types: ["Files"] } });
  const overlay = screen.getByText("Drop to replace the image");
  const handled = !drop(title, png());

  // Assert
  expect(handled).toBe(true);
  expect(overlay.isConnected).toBe(false);
  expect(screen.getByText("harbor-view.png")).toBeTruthy();
});

it("keeps the browser from opening a file dropped while a removal is staged, and ignores it", () => {
  // Arrange
  const { open } = setup(`<p><img src="${source}" alt="Map"></p>`);
  open();
  fireEvent.click(screen.getByRole("button", { name: "Remove selected image from this field" }));
  const apply = screen.getByRole("button", { name: "Apply" });

  // Act
  const overHandled = !fireEvent.dragOver(apply, { dataTransfer: { files: [], types: ["Files"] } });
  const dropHandled = !drop(apply, png());

  // Assert
  expect(overHandled && dropHandled).toBe(true);
  expect(screen.queryByText("Drop to replace the image")).toBeNull();
  expect(screen.queryByText("harbor-view.png")).toBeNull();
  expect(screen.getByRole("button", { name: "Keep image" })).toBeTruthy();
});

it("says which file types work when a refused one is dropped", () => {
  // Arrange
  const { open } = setup(`<p><img src="${source}" alt="Map"></p>`);
  open();

  // Act
  const handled = !drop(screen.getByRole("dialog"), new File(["gif"], "spinner.gif", { type: "image/gif" }));

  // Assert
  expect(handled).toBe(true);
  expect(screen.getByRole("alert").textContent).toMatch(/PNG or JPEG/);
  expect(screen.queryByText("spinner.gif")).toBeNull();
  drop(screen.getByRole("dialog"), png());
  expect(screen.queryByRole("alert")).toBeNull();
});

it("clears the refused-type message once the author moves on", () => {
  // Arrange
  const { open } = setup(`<p><img src="${source}" alt="Map"></p><p><img src="${source}" alt="Legend"></p>`);
  open();
  const gif = () => new File(["gif"], "spinner.gif", { type: "image/gif" });

  // Act & Assert
  drop(screen.getByRole("dialog"), gif());
  fireEvent.click(screen.getByRole("button", { name: "Remove selected image from this field" }));
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Keep image" }));
  expect(screen.queryByRole("alert")).toBeNull();

  drop(screen.getByRole("dialog"), gif());
  fireEvent.click(screen.getByRole("button", { name: "Add image" }));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("shows no drop cursor while a dropped file would be ignored", () => {
  // Arrange
  const { open } = setup(`<p><img src="${source}" alt="Map"></p>`);
  open();
  fireEvent.click(screen.getByRole("button", { name: "Remove selected image from this field" }));
  const dataTransfer = { files: [], types: ["Files"], dropEffect: "copy" };

  // Act
  fireEvent.dragOver(screen.getByRole("button", { name: "Apply" }), { dataTransfer });

  // Assert
  expect(dataTransfer.dropEffect).toBe("none");
});

const table = "<table><tbody><tr><td>Opening hours</td></tr></tbody></table>";

it("keeps markup the editor does not model when a link is added, and Undo restores the original", () => {
  // Arrange
  const stored = `${table}<p>Trail <img src="${source}" alt="Map"> legend</p>`;
  const { editor, open, writes } = setup(stored);
  open();

  // Act
  change("Link", "https://example.org/trails");
  apply();

  // Assert
  expect(writes.at(-1)).toBe(stored.replace(`<img src="${source}" alt="Map">`,
    `<a target="_blank" rel="noopener noreferrer" href="https://example.org/trails"><img src="${source}" alt="Map" /></a>`));
  editor.commands.undo();
  expect(writes.at(-1)).toBe(stored);
});

it("keeps markup the editor does not model when a link is removed", () => {
  // Arrange
  const stored = `${table}<p>Trail <a href="https://example.org/trails"><img src="${source}" alt="Map"></a> legend</p>`;
  const { open, writes } = setup(stored);
  open();

  // Act
  change("Link", "");
  apply();

  // Assert
  expect(writes.at(-1)).toBe(`${table}<p>Trail <img src="${source}" alt="Map" /> legend</p>`);
});

it("asks for alt text before a decorative image stops being decorative", () => {
  // Arrange
  const { image, open } = setup(`<p><img src="${source}" alt=""></p>`);
  open();

  // Act & Assert
  fireEvent.click(screen.getByRole("checkbox", { name: "Decorative image" }));
  expect(screen.getByRole("alert").textContent).toMatch(/alt text|decorative/i);
  expect(screen.getByRole("button", { name: "Apply" }).hasAttribute("disabled")).toBe(true);
  change("Alt text", "Trail map");
  apply();
  expect(image().getAttribute("alt")).toBe("Trail map");
});

it.each(["0.5", "0.5rem", "12.5%"])("accepts the positive fractional size %s", size => {
  // Arrange
  const { open } = setup(`<p><img src="${source}" alt="Map"></p>`);
  open();

  // Act
  change("Width", size);

  // Assert
  expect(screen.queryByRole("alert")).toBeNull();
});

it.each(["0", "0.0", "0rem", "-1"])("refuses the size %s", size => {
  // Arrange
  const { open } = setup(`<p><img src="${source}" alt="Map"></p>`);
  open();

  // Act
  change("Width", size);

  // Assert
  expect(screen.getByRole("alert").textContent).toContain("positive size");
});

it("refuses an https link without the two slashes", () => {
  // Arrange
  const { open } = setup(`<p><img src="${source}" alt="Map"></p>`);
  open();

  // Act
  change("Link", "https:example.org/trails");

  // Assert
  expect(screen.getByRole("alert").textContent).toContain("https://");
});

it("keeps an authored class the dialog would not accept when only the alt text changes", () => {
  // Arrange
  const { image, open } = setup(`<p><img src="${source}" alt="Map" class="w-1/2 md:w-full"></p>`);
  open();

  // Act & Assert
  change("Alt text", "Trail map");
  expect(screen.queryByRole("alert")).toBeNull();
  apply();
  expect(image().getAttribute("class")).toBe("w-1/2 md:w-full");
  open();
  change("CSS class", "w-1/3");
  expect(screen.getByRole("alert").textContent).toContain("class names");
});

it.each([
  ["display: block; margin-inline: auto;", "center"],
  ["display: block; margin: 0px auto;", "center"],
  ["display: block; margin: 0;", "inline"],
  ["float: left;", "left"],
  ["float: right;", "right"],
])("places the editor's resize frame by the image's position: %s", (style, align) => {
  // Arrange & Act
  const { image } = setup(`<p><img src="${source}" alt="Map" style="${style}"></p>`);

  // Assert
  expect(image().closest<HTMLElement>("[data-resize-container]")!.dataset.align).toBe(align);
});

it("lets Undo restore the original source when the changed link also holds text", () => {
  // Arrange
  const stored = `${table}<p><a href="https://example.org/a">Trail <img src="${source}" alt="Map"></a> legend</p>`;
  const { editor, open, writes } = setup(stored);
  open();

  // Act
  change("Link", "https://example.org/b");
  apply();
  editor.commands.undo();

  // Assert
  expect(writes.at(-2)).toContain('href="https://example.org/b"');
  expect(writes.at(-1)).toBe(stored);
});
