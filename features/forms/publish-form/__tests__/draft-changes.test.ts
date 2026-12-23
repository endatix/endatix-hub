import { describe, expect, it } from "vitest";
import type { DraftChange } from "@/lib/endatix-api/forms/draft-types";
import { listChanges, MAX_ROWS } from "../draft-changes";

const city = { type: "text", name: "city", title: "City" };
const live = {
  title: "Trip",
  pages: [
    { name: "p1", title: "Start", elements: [city] },
    { name: "p2", elements: [{ type: "panel", name: "o", title: "Home" }] },
  ],
};
const list = (changes: DraftChange[], draft: object = live) =>
  listChanges({
    publishedNumber: 3,
    changes,
    publishedJson: JSON.stringify(live),
    draftJson: JSON.stringify(draft),
  });
const rowOf = (change: DraftChange, draft?: object) =>
  list([change], draft).pages[0];

describe("the changes an author reads before publishing", () => {
  it("names the page and the question by their titles, with the old and the new text", () => {
    // Arrange
    const path = "/pages/name:p1/elements/name:city/title";

    // Act
    const page = rowOf({
      kind: "changed",
      path,
      before: "City",
      after: "Town",
    });

    // Assert
    expect(page).toMatchObject({
      title: "Start",
      rows: [
        {
          kind: "changed",
          subject: "City",
          property: "title",
          before: "City",
          after: "Town",
        },
      ],
    });
  });

  it("names a removed question as the live form had it", () => {
    // Arrange
    const path = "/pages/name:p1/elements/name:city";
    const draft = { pages: [{ name: "p1", title: "Start", elements: [] }] };

    // Act
    const page = rowOf({ kind: "removed", path, before: city }, draft);

    // Assert
    expect(page).toMatchObject({
      title: "Start",
      rows: [{ kind: "removed", subject: "City" }],
    });
  });

  it.each<[string, DraftChange, string, string | undefined]>([
    [
      "a setting of the survey",
      { kind: "changed", path: "/title", before: "Trip", after: "Tour" },
      "Form",
      "title",
    ],
    [
      "a page without a title",
      { kind: "moved", path: "/pages/name:p2" },
      "p2",
      undefined,
    ],
  ])("groups %s", (_, change, title, property) => {
    // Act
    const page = rowOf(change);

    // Assert
    expect(page.title).toBe(title);
    expect(page.rows[0].property).toBe(property);
  });

  it("reads escaped names, choices by value and nested settings", () => {
    // Arrange
    const survey = {
      pages: [
        {
          name: "a/b",
          elements: [
            { name: "q", choices: [{ value: 1, text: { default: "One" } }] },
          ],
        },
      ],
    };
    const path =
      "/pages/name:a~1b/elements/name:q/choices/value:1/text/default";

    // Act
    const page = rowOf(
      { kind: "changed", path, before: "1", after: "One" },
      survey,
    );

    // Assert
    expect(page).toMatchObject({
      title: "a/b",
      rows: [
        {
          kind: "changed",
          subject: "q › One",
          property: "text › default",
          before: "1",
          after: "One",
        },
      ],
    });
  });

  const title = "/pages/name:p1/elements/name:city/title";
  it("shows plain text of rich text, shortened", () => {
    // Arrange
    const long = `<p>${"word ".repeat(100)}</p>`;

    // Act
    const [row] = rowOf({
      kind: "changed",
      path: title,
      before: long,
      after: "<b>City</b> &amp; country",
    }).rows;

    // Assert
    expect(row.before).toMatch(/^word word/);
    expect(row.before!.length).toBeLessThanOrEqual(121);
    expect(row.after).toBe("City & country");
  });

  it("keeps the comparisons of an expression", () => {
    // Arrange
    const after = "{age} < 18 or {age} > 65";
    const path = "/pages/name:p1/elements/name:city/visibleIf";

    // Act
    const [row] = rowOf({ kind: "added", path, after }).rows;

    // Assert
    expect(row.after).toBe(after);
  });

  it.each<[string, unknown, unknown]>([
    ["only its markup changed", "City", "<b>City</b>"],
    ["a translation was added", "City", { default: "City", de: "Stadt" }],
    ["one side has no single text", "City", { de: "Stadt" }],
  ])("shows no texts that would mislead when %s", (_, before, after) => {
    // Act
    const [row] = rowOf({ kind: "changed", path: title, before, after }).rows;

    // Assert
    expect(row).toEqual({
      kind: "changed",
      subject: "City",
      property: "title",
    });
  });

  it("keeps two pages of the same title, and a page called Form, apart", () => {
    // Arrange
    const survey = {
      pages: ["a", "b"].map((name) => ({ name, title: "Form" })),
    };
    const changes = ["/title", "/pages/name:a/title", "/pages/name:b/title"];

    // Act
    const { pages } = list(
      changes.map((path) => ({ kind: "added", path, after: "x" })),
      survey,
    );

    // Assert
    expect(pages.map(({ rows }) => rows.length)).toEqual([1, 1, 1]);
  });

  it("lists a large comparison up to a limit and counts all of it", () => {
    // Arrange
    const changes = Array.from({ length: MAX_ROWS + 5 }, () => ({
      kind: "moved" as const,
      path: "/pages/name:p1/elements/name:city",
    }));

    // Act
    const { total, shown, pages } = list(changes);

    // Assert
    expect({ total, shown }).toEqual({ total: MAX_ROWS + 5, shown: MAX_ROWS });
    expect(pages[0].rows).toHaveLength(MAX_ROWS);
  });

  it("says that changes cannot be listed when the API only names the root", () => {
    // Act
    const changes = listChanges({
      publishedNumber: 3,
      changes: [{ kind: "changed", path: "" }],
      publishedJson: "{ not a survey",
      draftJson: "{}",
    });

    // Assert
    expect(changes).toMatchObject({ isListed: false, pages: [] });
  });

  it("lists nothing for an unedited form that was never published", () => {
    // Act
    const changes = listChanges({ publishedNumber: null, changes: [] });

    // Assert
    expect(changes).toEqual({
      publishedNumber: null,
      isListed: true,
      total: 0,
      shown: 0,
      pages: [],
    });
  });
});
