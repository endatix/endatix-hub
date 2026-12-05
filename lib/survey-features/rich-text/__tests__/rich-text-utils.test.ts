import { describe, expect, it } from "vitest";
import {
  breakBetweenWords,
  normalizeWhitespace,
  unwrapSingleParagraph,
} from "../rich-text-utils";

describe("normalizeWhitespace", () => {
  it("should return empty string for empty string", () => {
    const value = "";
    const result = normalizeWhitespace(value);
    expect(result).toBe("");
  });

  it("should return empty string for null", () => {
    const value = null as unknown as string;
    const result = normalizeWhitespace(value);
    expect(result).toBe("");
  });

  it("should return empty string for undefined", () => {
    const value = undefined as unknown as string;
    const result = normalizeWhitespace(value);
    expect(result).toBe("");
  });

  it("should return trimmed text for normal string", () => {
    const value = "  hello world  ";
    const result = normalizeWhitespace(value);
    expect(result).toBe("hello world");
  });

  it("should replace non-breaking spaces with regular spaces", () => {
    const value = "hello\u00A0world";
    const result = normalizeWhitespace(value);
    expect(result).toBe("hello world");
  });

  it("should replace HTML non-breaking spaces with regular spaces", () => {
    const value = "hello&nbsp;world";
    const result = normalizeWhitespace(value);
    expect(result).toBe("hello world");
  });

  it("should replace multiple non-breaking spaces", () => {
    const value = "hello\u00A0\u00A0world";
    const result = normalizeWhitespace(value);
    expect(result).toBe("hello  world");
  });

  it("should handle non-breaking spaces and trim together", () => {
    const value = "\u00A0  hello world  \u00A0";
    const result = normalizeWhitespace(value);
    expect(result).toBe("hello world");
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

describe("breakBetweenWords", () => {
  it("should replace a non-breaking space between two words", () => {
    const result = breakBetweenWords("<p>a\u00A0b&nbsp;c</p>");
    expect(result).toBe("<p>a b c</p>");
  });

  it("should keep the width of a run between words and break after it", () => {
    const result = breakBetweenWords("a\u00A0\u00A0b");
    expect(result).toBe("a\u00A0 b");
  });

  it("should break between words joined across inline tags", () => {
    const result = breakBetweenWords("existing&nbsp;<strong>insurance</strong>&nbsp;policy");
    expect(result).toBe("existing <strong>insurance</strong> policy");
  });

  it.each([
    { name: "leading run", text: "\u00A0\u00A0Item" },
    { name: "run after a block tag", text: "<p>&nbsp;&nbsp;Item</p>" },
    { name: "run before a block tag", text: "<p>Item&nbsp;&nbsp;</p>" },
    { name: "run after a line break", text: "one<br />&nbsp;&nbsp;two" },
    { name: "run between list items", text: "<ul><li>one</li>&nbsp;<li>two</li></ul>" },
    { name: "trailing space", text: "Item\u00A0" },
    { name: "next to a plain space", text: "one \u00A0two" },
    { name: "next to a plain space across a tag", text: "one <em>\u00A0two</em>" },
    { name: "literal entity text", text: "a&amp;nbsp;b" },
    { name: "inline code", text: "x <code>a\u00A0b</code> y" },
    { name: "preformatted text", text: "<pre>a\u00A0b <span>c\u00A0d</span></pre>" },
  ])("should keep non-breaking spaces that do not join words: $name", ({ text }) => {
    expect(breakBetweenWords(text)).toBe(text);
  });

  it("should leave markup and other entities untouched", () => {
    const html = '<a href="https://x.com/a%C2%A0b" title="a&nbsp;b">a&nbsp;&lt;b&gt;</a>';
    expect(breakBetweenWords(html)).toBe('<a href="https://x.com/a%C2%A0b" title="a&nbsp;b">a &lt;b&gt;</a>');
  });

  it("should handle a long run in linear time", () => {
    const started = performance.now();
    breakBetweenWords(`a${"\u00A0".repeat(200_000)}`);
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it("should return empty string for a missing value", () => {
    expect(breakBetweenWords(undefined as unknown as string)).toBe("");
  });
});
