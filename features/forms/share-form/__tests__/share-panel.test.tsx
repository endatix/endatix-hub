import { fireEvent, render, screen } from "@testing-library/react";
import { renderSVG } from "uqr";
import { describe, expect, it } from "vitest";
import { SharePanel } from "../ui/share-panel";

const PUBLIC = { isPublic: true, isEnabled: true };
const SHARE_URL = `${globalThis.location.origin}/share/123`;

/** What a crafted Hub link could put in place of the form's id. */
const CRAFTED_ID = '1" onload="alert(1)"><b>';
const ESCAPED_ID = "1%22%20onload%3D%22alert(1)%22%3E%3Cb%3E";

function renderPanel(formId = "123") {
  render(<SharePanel formId={formId} share={{ access: PUBLIC }} />);
}

function openEmbedCode(formId?: string) {
  renderPanel(formId);
  fireEvent.click(screen.getByRole("button", { name: "Show code" }));
  return screen.getByRole<HTMLTextAreaElement>("textbox", {
    name: "Embed code",
  });
}

function follows(first: HTMLElement, second: HTMLElement) {
  const position = first.compareDocumentPosition(second);
  return Boolean(position & Node.DOCUMENT_POSITION_FOLLOWING);
}

describe("SharePanel", () => {
  it("leads with who can open the form, then the link, the QR code and the embed code", () => {
    // Arrange
    const headings = ["Share link", "QR code", "Embed code"];

    // Act
    renderPanel();

    // Assert
    const parts = [
      screen.getByText("Anyone with the link can open this form."),
      ...headings.map((name) => screen.getByRole("heading", { name })),
    ];
    const inOrder = parts
      .slice(1)
      .every((part, index) => follows(parts[index], part));
    expect(inOrder).toBe(true);
    expect(screen.getByDisplayValue(SHARE_URL)).toBeDefined();
  });

  it("offers the QR code it shows as a file, with the quiet zone scanners need", () => {
    // Arrange
    const expected = renderSVG(SHARE_URL, { ecc: "M", border: 4 });

    // Act
    renderPanel();

    // Assert
    const image = screen.getByRole("img", { name: /QR code/ });
    const download = screen.getByRole("link", { name: "Download QR code" });
    const svg = decodeURIComponent(image.getAttribute("src") ?? "");
    expect(svg).toBe(`data:image/svg+xml;charset=utf-8,${expected}`);
    expect(download.getAttribute("href")).toBe(image.getAttribute("src"));
    expect(download.getAttribute("download")).toBe("form-123-qr-code.svg");
  });

  it("escapes a crafted form id in the link and the QR code", () => {
    // Arrange
    const escapedUrl = `${globalThis.location.origin}/share/${ESCAPED_ID}`;
    const expected = renderSVG(escapedUrl, { ecc: "M", border: 4 });

    // Act
    renderPanel(CRAFTED_ID);

    // Assert
    const image = screen.getByRole("img", { name: /QR code/ });
    const svg = decodeURIComponent(image.getAttribute("src") ?? "");
    expect(screen.getByDisplayValue(escapedUrl)).toBeDefined();
    expect(svg).toBe(`data:image/svg+xml;charset=utf-8,${expected}`);
  });

  it("keeps a crafted form id inside its attribute in the embed code", () => {
    // Arrange
    const snippet = document.createElement("template");

    // Act
    const textarea = openEmbedCode(CRAFTED_ID);

    // Assert
    snippet.innerHTML = textarea.value;
    const script = snippet.content.querySelector("script");
    expect(snippet.content.childNodes).toHaveLength(1);
    expect(script?.getAttributeNames()).toEqual(["src", "data-form-id"]);
    expect(script?.dataset.formId).toBe(ESCAPED_ID);
  });

  it("omits data-height-mode from the default auto-resize snippet", () => {
    // Arrange
    const formAttribute = 'data-form-id="123"';

    // Act
    const textarea = openEmbedCode();

    // Assert
    expect(textarea.value).toContain(formAttribute);
    expect(textarea.value).not.toContain("data-height-mode");
  });

  it('adds data-height-mode="fill" when Fill container is selected, without wrapping the script', () => {
    // Arrange
    const textarea = openEmbedCode();

    // Act
    fireEvent.click(screen.getByRole("radio", { name: /fill container/i }));

    // Assert
    // No wrapper div: customers embedding fill mode into their own
    // existing sized container shouldn't have to strip one out first.
    expect(textarea.value).toContain('data-height-mode="fill"');
    expect(textarea.value.startsWith("<script")).toBe(true);
  });

  it("removes data-height-mode again when switching back to Auto-resize", () => {
    // Arrange
    const textarea = openEmbedCode();
    fireEvent.click(screen.getByRole("radio", { name: /fill container/i }));

    // Act
    fireEvent.click(screen.getByRole("radio", { name: /auto-resize/i }));

    // Assert
    expect(textarea.value).not.toContain("data-height-mode");
  });
});
