// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import fixture from "@/packages/survey-journal/__tests__/fixtures/title-and-rename.json";
import { journalBatch } from "../journal-batch";

it("snapshots the title before the rename at cursor 199", async () => {
  const edit = {
    saveNo: 12,
    records: fixture.records,
    jsonData: JSON.stringify(fixture.terminal),
  };
  const base = {
    jsonData: JSON.stringify(fixture.base),
    recordsSinceSnapshot: 199,
  };
  const result = await journalBatch("editor", edit, base);
  expect(
    result.snapshots?.map((c) => [c.afterRecord, JSON.parse(c.jsonData)]),
  ).toEqual([[1, fixture.prefix]]);
  expect(result.jsonData).toBe(edit.jsonData);
});

it("takes a snapshot at a group's end from the group, without replaying it", async () => {
  const replay = await import("@endatix/survey-journal/replay");
  const spy = vi.spyOn(replay, "verifiedCheckpoints");
  const prefix = JSON.stringify(fixture.prefix);
  const terminal = JSON.stringify(fixture.terminal);
  const edit = {
    saveNo: 3,
    records: fixture.records,
    jsonData: terminal,
    groups: [
      { start: 0, end: 1, before: JSON.stringify(fixture.base), after: prefix },
      { start: 1, end: 2, before: prefix, after: terminal },
    ],
  };
  const base = {
    jsonData: JSON.stringify(fixture.base),
    recordsSinceSnapshot: 199,
  };
  const result = await journalBatch("editor", edit, base);
  expect(result.snapshots).toEqual([{ afterRecord: 1, jsonData: prefix }]);
  expect(spy).not.toHaveBeenCalled();
});
