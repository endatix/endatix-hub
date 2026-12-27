import { describe, expect, it } from "vitest";
import { pickReleases } from "../pick-releases";
import { RELEASES } from "../releases";
import { SAMPLE_MAJOR, SAMPLE_SMALL } from "./sample-releases";

const LATER_MAJOR = { ...SAMPLE_MAJOR, edition: 3 };
const LATER_SMALL = { ...SAMPLE_SMALL, edition: 4 };

describe("RELEASES", () => {
  it("counts its editions up from 1, each used once", () => {
    // Act
    const editions = RELEASES.map(({ edition }) => edition);

    // Assert
    const rising = editions.every(
      (edition, index) =>
        Number.isInteger(edition) && edition > (editions[index - 1] ?? 0),
    );
    expect(rising).toBe(true);
  });
});

describe("pickReleases", () => {
  const all = [SAMPLE_MAJOR, SAMPLE_SMALL, LATER_MAJOR, LATER_SMALL];

  it.each([
    ["everything missed, newest first", all, 1, [4, 3, 2]],
    ["the last major release and later ones when all is read", all, 4, [4, 3]],
    ["the same without a record", all, null, [4, 3]],
    ["the newest one when no release was major", [SAMPLE_SMALL], 2, [2]],
    ["nothing without releases", [], 0, []],
  ])("shows %s", (_what, releases, seenBefore, expected) => {
    // Act
    const picked = pickReleases(releases, seenBefore);

    // Assert
    expect(picked.map(({ edition }) => edition)).toEqual(expected);
  });
});
