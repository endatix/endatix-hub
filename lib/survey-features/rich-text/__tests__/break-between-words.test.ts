import { describe, expect, it } from "vitest";
import { breakBetweenWords } from "../break-between-words";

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
    { html: "a&nbsp;<strong>&nbsp;b</strong>", expected: "a&nbsp;<strong> b</strong>" },
    { html: "<em>a&nbsp;</em>&nbsp;b", expected: "<em>a&nbsp;</em> b" },
    { html: "a&nbsp;<code>&nbsp;b</code>", expected: "a <code>&nbsp;b</code>" },
  ])("should break a run that spans inline tags once, at its last breakable space: $html", ({ html, expected }) => {
    expect(breakBetweenWords(html)).toBe(expected);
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

  it.each([
    { name: "U+00A0", space: "\u00A0" },
    { name: "&nbsp; entities", space: "&nbsp;" },
  ])("should handle a long run of $name in linear time", ({ space }) => {
    const started = performance.now();
    breakBetweenWords(`<p>a${space.repeat(200_000)}b</p>`);
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it("should return empty string for a missing value", () => {
    expect(breakBetweenWords(undefined as unknown as string)).toBe("");
  });
});
