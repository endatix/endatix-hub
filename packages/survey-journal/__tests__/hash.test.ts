import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { canonicalSurvey, writerHash } from "../hash";
import { sha256 } from "../sha256";

describe("canonicalSurvey", () => {
  it("sorts object keys at every depth and keeps array order", () => {
    // Arrange
    const jsonData = JSON.stringify({
      b: { d: null, c: [3, 1] },
      a: [{ z: 1, y: 2 }, "x", true],
    });

    // Act
    const canonical = canonicalSurvey(jsonData);

    // Assert
    expect(canonical).toBe(
      '{"a":[{"y":2,"z":1},"x",true],"b":{"c":[3,1],"d":null}}',
    );
  });

  it("orders keys by UTF-16 code unit, not by locale", () => {
    // Arrange
    const jsonData = JSON.stringify({ a: 1, B: 2, "～": 3, "\u{1F600}": 4 });

    // Act
    const keys = Object.keys(JSON.parse(canonicalSurvey(jsonData)));

    // Assert
    expect(keys).toEqual(["B", "a", "\u{1F600}", "～"]);
  });

  it("puts integer-like keys first, in numeric order", () => {
    // Arrange
    const jsonData = JSON.stringify({ b: 1, "10": 2, a: 3, "2": 4 });

    // Act
    const canonical = canonicalSurvey(jsonData);

    // Assert
    expect(canonical).toBe('{"2":4,"10":2,"a":3,"b":1}');
  });

  it("passes a primitive document through unchanged", () => {
    expect(canonicalSurvey("42")).toBe("42");
    expect(canonicalSurvey("null")).toBe("null");
  });
});

describe("writerHash", () => {
  it("is the SHA-256 hex of the canonical text", async () => {
    // Arrange
    const jsonData = JSON.stringify({ b: { d: null, c: [3, 1] }, a: 1 });

    // Act
    const hash = await writerHash(jsonData);

    // Assert
    expect(hash).toBe(
      "94b7d74600c5be670c51985ed030ce65f8ca1918dce212980cbfa751690ea44d",
    );
  });

  it("is the same for documents that differ only in key order", async () => {
    const first = await writerHash('{"title":"T","pages":[]}');
    const second = await writerHash('{"pages":[],"title":"T"}');

    expect(first).toBe(second);
  });
});

describe("writerHash without crypto.subtle", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("gives the same digest over plain HTTP, where crypto.subtle is missing", async () => {
    // Arrange
    const jsonData = JSON.stringify({ b: { d: null, c: [3, 1] }, a: 1 });
    vi.stubGlobal("crypto", {});

    // Act
    const hash = await writerHash(jsonData);

    // Assert
    expect(hash).toBe(
      "94b7d74600c5be670c51985ed030ce65f8ca1918dce212980cbfa751690ea44d",
    );
  });
});

describe("sha256", () => {
  const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
  const node = (bytes: Uint8Array) =>
    createHash("sha256").update(bytes).digest("hex");

  it("matches Node at every length across the padding and block edges", () => {
    for (let length = 0; length <= 130; length++) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 31 + 7) % 256);
      expect(hex(sha256(bytes)), `length ${length}`).toBe(node(bytes));
    }
  });

  it("matches Node on multi-byte UTF-8 text", () => {
    // Arrange
    const bytes = new TextEncoder().encode("Анкета ～ 😀 ".repeat(40));

    // Act + Assert
    expect(hex(sha256(bytes))).toBe(node(bytes));
  });
});
