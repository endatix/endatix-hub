import { describe, expect, it } from "vitest";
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

  it("compares a 1 MB survey in seconds", () => {
    // Arrange
    const survey = (title: string) =>
      JSON.stringify(
        Array.from({ length: 20_000 }, (_, i) => ({ name: `q${i}`, title })),
      );
    const from = performance.now();

    // Act
    jsonChanges({ publishedJson: survey("Old"), draftJson: survey("New") });

    // Assert
    expect(performance.now() - from).toBeLessThan(4000);
  });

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
