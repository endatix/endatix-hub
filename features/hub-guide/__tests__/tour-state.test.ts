import { describe, expect, it } from "vitest";
import { describeTour, newestEdition } from "../tour-state";

const SMALL = { edition: 1, major: false };
const MAJOR = { edition: 2, major: true };
const LATER_SMALL = { edition: 3, major: false };
const AUTHOR = { seenEdition: 0, canEditForms: true };

describe("newestEdition", () => {
  it("is 0 while no release has news, so the first tour still reaches people who start now", () => {
    // Act
    const newest = newestEdition([]);

    // Assert
    expect(newest).toBe(0);
  });
});

describe("describeTour", () => {
  it.each([
    ["an author who has not seen a major release", AUTHOR, [MAJOR], true, true],
    [
      "someone who cannot edit forms",
      { seenEdition: 0, canEditForms: false },
      [MAJOR],
      true,
      false,
    ],
    ["a small release", AUTHOR, [SMALL], true, false],
    [
      "two skipped releases, one of them major",
      { seenEdition: 1, canEditForms: true },
      [SMALL, MAJOR, LATER_SMALL],
      true,
      true,
    ],
    [
      "a small release after a major one that was seen",
      { seenEdition: 2, canEditForms: true },
      [SMALL, MAJOR, LATER_SMALL],
      true,
      false,
    ],
    [
      "a release that was seen",
      { seenEdition: 2, canEditForms: true },
      [SMALL, MAJOR],
      false,
      false,
    ],
    [
      "a new person",
      { seenEdition: null, canEditForms: true },
      [MAJOR],
      false,
      false,
    ],
    ["a session without a record", null, [MAJOR], false, false],
    ["no releases", AUTHOR, [], false, false],
  ])("%s", (_who, guide, releases, unseen, opensByItself) => {
    // Act
    const tour = describeTour(guide, releases);

    // Assert
    expect(tour).toEqual({ unseen, opensByItself });
  });
});
