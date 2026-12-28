import { describe, expect, it, vi } from "vitest";
import { jsonChanges, MAX_LINES } from "../json-changes.server";

const linesOf = (publishedJson?: string, draftJson?: string) =>
  jsonChanges({ publishedJson, draftJson })!.hunks.flatMap(
    ({ lines }) => lines,
  );

describe("the JSON changes", () => {
  it("indents both texts and keeps only the lines around a change", () => {
    // Arrange
    const pages = Array.from({ length: 50 }, (_, i) => ({ name: `p${i}` }));

    // Act
    const lines = linesOf(
      JSON.stringify({ title: "Old", pages }),
      JSON.stringify({ title: "New", pages }),
    );

    // Assert
    expect(lines).toContain('-  "title": "Old",');
    expect(lines).toContain('+  "title": "New",');
    expect(lines.length).toBeLessThan(10);
  });

  it("keeps number literals a JS number cannot hold", () => {
    // Act
    const lines = linesOf('{"n":1}', '{"n":12345678901234567890.10}');

    // Assert
    expect(lines).toContain('+  "n": 12345678901234567890.10');
  });

  it("shows the characters that the API escapes, and no control characters", () => {
    // Act
    const lines = linesOf(
      "{}",
      String.raw`{"a":"\u0413\u0440 \u0027x\u0027 \uD83D\uDE00 \u003Cb\u003E \u0022 \u0000 \\u0041"}`,
    );

    // Assert
    expect(lines).toContain(
      String.raw`+  "a": "Гр 'x' 😀 <b> \u0022 \u0000 \\u0041"`,
    );
  });

  it("shows a text that is not valid JSON as it is", () => {
    // Act & Assert
    expect(linesOf("{}", String.raw`{"a": \U0041 \u00`).join()).toContain(
      String.raw`\U0041 \u00`,
    );
  });

  it("has none when the comparison carries no texts", () => {
    // Act
    const changes = jsonChanges({});

    // Assert
    expect(changes).toEqual({ hunks: [], isCut: false });
  });

  it("stops after a number of lines and says so", () => {
    // Arrange
    const list = JSON.stringify(Array.from({ length: 3000 }, (_, i) => i));

    // Act
    const changes = jsonChanges({ publishedJson: "[]", draftJson: list })!;

    // Assert
    expect(changes.isCut).toBe(true);
    expect(changes.hunks.flatMap(({ lines }) => lines)).toHaveLength(MAX_LINES);
  });

  it("holds the Hub for well under a second for a 1 MB survey that changed everywhere", () => {
    // Arrange
    const survey = (title: string) =>
      JSON.stringify(
        Array.from({ length: 20_000 }, (_, i) => ({ name: `q${i}`, title })),
      );
    const from = performance.now();

    // Act
    jsonChanges({ publishedJson: survey("Old"), draftJson: survey("New") });

    // Assert
    expect(performance.now() - from).toBeLessThan(1000);
  });

  it.each([
    ["the first text", [0, 301]],
    ["both texts", [0, 200, 301]],
  ])("gives up when indenting %s took all the time", (_, times) => {
    // Arrange
    const now = vi.spyOn(performance, "now").mockReturnValue(times.at(-1)!);
    times.forEach((time) => now.mockReturnValueOnce(time));

    // Act
    const changes = jsonChanges({ publishedJson: "[1]", draftJson: "[2]" });

    // Assert
    expect(changes).toBeUndefined();
  });

  it.each([
    { levels: 64, isCompared: true },
    { levels: 65, isCompared: false },
  ])(
    "compares $levels nested levels: $isCompared",
    ({ levels, isCompared }) => {
      // Arrange
      const nested = (value: number) =>
        `${"[".repeat(levels)}"[", ${value}${"]".repeat(levels)}`;

      // Act
      const changes = jsonChanges({
        publishedJson: nested(1),
        draftJson: nested(2),
      });

      // Assert
      expect(changes !== undefined).toBe(isCompared);
    },
  );

  it("still compares a survey of 900,000 characters", () => {
    // Arrange
    // Only the length counts here: a busy machine would run out of the real time.
    vi.spyOn(performance, "now").mockReturnValue(0);
    const survey = (title: string) =>
      JSON.stringify({ title, text: "x".repeat(900_000) });

    // Act
    const lines = linesOf(survey("Old"), survey("New"));

    // Assert
    expect(lines).toContain('+  "title": "New",');
  });

  it.each(["publishedJson", "draftJson"])(
    "does not start on a %s that is too long",
    (side) => {
      // Arrange
      const texts = { publishedJson: "[1]", draftJson: "[2]" };

      // Act
      const changes = jsonChanges({
        ...texts,
        [side]: JSON.stringify("x".repeat(1_000_000)),
      });

      // Assert
      expect(changes).toBeUndefined();
    },
  );

  it("gives up on two surveys that have little in common", () => {
    // Arrange
    const list = (from: number) =>
      JSON.stringify(Array.from({ length: 5000 }, (_, i) => from + i));

    // Act
    const changes = jsonChanges({
      publishedJson: list(0),
      draftJson: list(10_000),
    });

    // Assert
    expect(changes).toBeUndefined();
  });
});
