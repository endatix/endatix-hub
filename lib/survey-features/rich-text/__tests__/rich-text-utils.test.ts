import { describe, expect, it } from "vitest";
import { trimAsciiWhitespace, unwrapSingleParagraph } from "../rich-text-utils";

describe("trimAsciiWhitespace", () => {
  it("should trim ASCII whitespace and keep non-breaking spaces", () => {
    expect(trimAsciiWhitespace(" \n\u00A0\u00A0Item\u00A0\t ")).toBe("\u00A0\u00A0Item\u00A0");
  });

  it("should trim a long run of spaces in linear time", () => {
    const started = performance.now();
    expect(trimAsciiWhitespace(`${" ".repeat(200_000)}a${" ".repeat(200_000)}`)).toBe("a");
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});

describe("unwrapSingleParagraph", () => {
  it("should return empty string for empty string", () => {
    const value = "";
    const result = unwrapSingleParagraph(value);
    expect(result).toBe("");
  });

  it("should return empty string for null", () => {
    const value = null as unknown as string;
    const result = unwrapSingleParagraph(value);
    expect(result).toBe("");
  });

  it("should return empty string for undefined", () => {
    const value = undefined as unknown as string;
    const result = unwrapSingleParagraph(value);
    expect(result).toBe("");
  });

  it("should unwrap single paragraph and trim content", () => {
    const value = "<p>Simple text</p>";
    const result = unwrapSingleParagraph(value);
    expect(result).toBe("Simple text");
  });

  it("should unwrap paragraph with nested formatting tags", () => {
    const value = "<p><strong>Bold text</strong></p>";
    const result = unwrapSingleParagraph(value);
    expect(result).toBe("<strong>Bold text</strong>");
  });

  it("should unwrap paragraph with mixed formatting", () => {
    const value = "<p>Hello <strong>world</strong> and <em>universe</em></p>";
    const result = unwrapSingleParagraph(value);
    expect(result).toBe("Hello <strong>world</strong> and <em>universe</em>");
  });

  it("should return original text for multi-paragraph content", () => {
    const value = "<p>First</p><p>Second</p>";
    const result = unwrapSingleParagraph(value);
    expect(result).toBe(value);
  });

  it("should return original text when not wrapped in paragraph tags", () => {
    const value = "Just plain text";
    const result = unwrapSingleParagraph(value);
    expect(result).toBe("Just plain text");
  });

  it("should handle self-closing tags in paragraph", () => {
    const value = "<p>Text with <br/> line break</p>";
    const result = unwrapSingleParagraph(value);
    expect(result).toBe("Text with <br/> line break");
  });

  it("should handle paragraph with links", () => {
    const value = "<p>Visit <a href='https://example.com'>this link</a></p>";
    const result = unwrapSingleParagraph(value);
    expect(result).toBe("Visit <a href='https://example.com'>this link</a>");
  });

  it("should be case insensitive for p tag", () => {
    const value = "<P>Uppercase tags</P>";
    const result = unwrapSingleParagraph(value);
    expect(result).toBe("Uppercase tags");
  });

  it("should trim whitespace when unwrapping", () => {
    const value = "<p>  trimmed content  </p>";
    const result = unwrapSingleParagraph(value);
    expect(result).toBe("trimmed content");
  });
});

describe("unwrapSingleParagraph on very large content", () => {
  /** The most one save may send, in characters. */
  const SIZE_LIMIT = 20_000_000;
  const long = "a".repeat(SIZE_LIMIT);

  it("unwraps a very large paragraph", () => {
    // Act
    const result = unwrapSingleParagraph(`<p>${long}</p>`);

    // Assert
    expect(result).toHaveLength(SIZE_LIMIT);
  });

  it("keeps very large content of two paragraphs", () => {
    // Arrange
    const value = `<p>${long}</p><p>b</p>`;

    // Act & Assert
    expect(unwrapSingleParagraph(value) === value).toBe(true);
  });

  it.each([
    ["an empty paragraph", "<p></p>", ""],
    ["a line break in the source", "<p>one\ntwo</p>", "<p>one\ntwo</p>"],
    ["a line separator", "<p>one\u2028two</p>", "<p>one\u2028two</p>"],
    ["a line break after the paragraph", "<p>one</p>\n", "<p>one</p>\n"],
    ["an inner tag with attributes", '<p>a<p class="x">b</p>', 'a<p class="x">b'],
    ["a paragraph with attributes", '<p class="x">a</p>', '<p class="x">a</p>'],
    ["an inner paragraph in capitals", "<p>a</P>b</p>", "<p>a</P>b</p>"],
  ])("handles %s", (_name, value, expected) => {
    // Act & Assert
    expect(unwrapSingleParagraph(value)).toBe(expected);
  });
});
