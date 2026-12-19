// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { IJournalRecord } from "survey-creator-core/collaboration";
import { canonicalSurvey } from "../hash";
import { replaySegment, verifiedCheckpoints } from "../replay";
import fixture from "./fixtures/title-and-rename.json";

const base = JSON.stringify(fixture.base);
const terminal = JSON.stringify(fixture.terminal);
const records = fixture.records as IJournalRecord[];

describe("replaySegment", () => {
  it("applies the records to the base document", () => {
    // Act
    const replayed = replaySegment(base, records);

    // Assert
    expect(canonicalSurvey(replayed)).toBe(canonicalSurvey(terminal));
  });

  it("leaves the caller's records unchanged", () => {
    // Arrange
    const before = JSON.stringify(records);

    // Act
    replaySegment(base, records);

    // Assert
    expect(JSON.stringify(records)).toBe(before);
  });

  it("throws when a record cannot be applied", () => {
    // Arrange
    const missing = {
      ...records[1],
      payload: { target: "/pages/p/elements/absent/name", value: "x" },
    } as IJournalRecord;

    // Act + Assert
    expect(() => replaySegment(base, [missing])).toThrow(
      "Draft journal replay failed.",
    );
  });
});

describe("verifiedCheckpoints", () => {
  it("returns the document after each offset", () => {
    // Act
    const checkpoints = verifiedCheckpoints({ base, terminal }, records, [1]);

    // Assert
    expect(checkpoints).toHaveLength(1);
    expect(checkpoints[0].afterRecord).toBe(1);
    expect(canonicalSurvey(checkpoints[0].jsonData)).toBe(
      canonicalSurvey(JSON.stringify(fixture.prefix)),
    );
  });

  it("returns no checkpoints and replays nothing when there are no offsets", () => {
    expect(verifiedCheckpoints({ base, terminal: "{}" }, records, [])).toEqual(
      [],
    );
  });

  it.each([
    ["not ascending", [1, 1]],
    ["past the journal", [3]],
    ["zero", [0]],
    ["not a whole number", [1.5]],
  ])("rejects offsets that are %s", (_, offsets) => {
    expect(() =>
      verifiedCheckpoints({ base, terminal }, records, offsets),
    ).toThrow(RangeError);
  });

  it("accepts an offset at the end of the journal", () => {
    const checkpoints = verifiedCheckpoints(
      { base, terminal },
      records,
      [1, 2],
    );

    expect(checkpoints.map((checkpoint) => checkpoint.afterRecord)).toEqual([
      1, 2,
    ]);
  });

  it("throws when the replayed journal differs from the local document", () => {
    // Arrange
    const local = JSON.stringify({
      ...fixture.terminal,
      title: "Edited elsewhere",
    });

    // Act + Assert
    expect(() =>
      verifiedCheckpoints({ base, terminal: local }, records, [1]),
    ).toThrow("Draft journal differs from the local document.");
  });
});
