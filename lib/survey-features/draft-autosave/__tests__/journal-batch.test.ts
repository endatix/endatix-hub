// @vitest-environment jsdom
import { expect, it } from "vitest";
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
  expect(result).not.toHaveProperty("jsonData");
});

it("replays a batch with no interior snapshot and refuses one that misses the document", async () => {
  const edit = {
    saveNo: 3,
    records: fixture.records,
    jsonData: JSON.stringify({ ...fixture.terminal, title: "Unrecorded" }),
  };
  const base = {
    jsonData: JSON.stringify(fixture.base),
    recordsSinceSnapshot: 0,
  };
  await expect(journalBatch("editor", edit, base)).rejects.toThrow(
    "Draft journal differs from the local document.",
  );
  const replayable = { ...edit, jsonData: JSON.stringify(fixture.terminal) };
  await expect(journalBatch("editor", replayable, base)).resolves.toMatchObject(
    { snapshots: [] },
  );
});
