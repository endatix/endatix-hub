import { fireEvent, render, screen } from "@testing-library/react";
import { encode } from "uqr";
import { describe, expect, it } from "vitest";
import { SharePanel } from "../ui/share-panel";

const PUBLIC = { isPublic: true, isEnabled: true };
const SHARE_URL = `${globalThis.location.origin}/share/123`;

function renderPanel() {
  render(<SharePanel formId="123" share={{ access: PUBLIC }} />);
}

function openEmbedCode() {
  renderPanel();
  fireEvent.click(screen.getByRole("button", { name: /embed code/i }));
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
    const modules = encode(SHARE_URL, { ecc: "M", border: 4 }).size;

    // Act
    renderPanel();

    // Assert
    const image = screen.getByRole("img", { name: /QR code/ });
    const download = screen.getByRole("link", { name: "Download QR code" });
    const svg = decodeURIComponent(image.getAttribute("src") ?? "");
    expect(svg).toContain(`viewBox="0 0 ${modules * 10} ${modules * 10}"`);
    expect(download.getAttribute("href")).toBe(image.getAttribute("src"));
    expect(download.getAttribute("download")).toBe("form-123-qr-code.svg");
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
