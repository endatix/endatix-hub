// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import fixture from "@/packages/survey-journal/__tests__/fixtures/title-and-rename.json";
import { DraftAutosave, type DraftWrite } from "../controller";
import { base, editor } from "./draft-editor-fixture";

/** `serverActions.bodySizeLimit` in next.config.ts. */
const ACTION_LIMIT = 20 * 1024 * 1024;
const bytesOf = (request: DraftWrite) =>
  new TextEncoder().encode(JSON.stringify(request)).byteLength;

/** An editor one record before the mark after which the API wants a snapshot. */
function beforeTheMark(description: string) {
  const large = (survey: object) => JSON.stringify({ description, ...survey });
  const isLarge = description.length > 500_000;
  const head = {
    ...base,
    jsonData: large(fixture.base),
    recordsSinceSnapshot: isLarge ? 99 : 199,
  };
  const session = editor(DraftAutosave.empty(head), head);
  session.ports.send.mockImplementation(async ({ version, jsonData }) => ({
    kind: "saved",
    head: {
      ...head,
      version: String(BigInt(version) + BigInt(1)),
      jsonData,
      recordsSinceSnapshot: 0,
    },
  }));
  return { ...session, large };
}

it("saves a survey whole when its journal would carry too many copies of it", async () => {
  // Arrange: 11 MB in UTF-8, in half as many characters.
  const { controller, ports, large, status } = beforeTheMark(
    "é".repeat(5_500_000),
  );
  controller.edit(large(fixture.terminal), fixture.records);

  // Act
  await controller.flush();

  // Assert
  const [request] = ports.send.mock.lastCall!;
  expect(bytesOf(request)).toBeLessThan(ACTION_LIMIT);
  expect(request.batch).toBeUndefined();
  expect(request.jsonData).toBe(large(fixture.terminal));
  expect(status()).toBe("saved");
});

it("journals the next edit of that survey again", async () => {
  // Arrange
  const { controller, ports, large } = beforeTheMark("é".repeat(5_500_000));
  controller.edit(large(fixture.terminal), fixture.records);
  await controller.flush();
  const retitled = { ...fixture.terminal, title: "Next" };
  const record = {
    v: 1,
    seq: 3,
    timestamp: 3,
    op: 0,
    payload: { target: "/title", value: "Next" },
  };

  // Act
  controller.edit(large(retitled), [record]);
  await controller.flush();

  // Assert
  const [request] = ports.send.mock.lastCall!;
  expect(request.version).toBe("9007199254740994");
  expect(request.batch?.records).toEqual([record]);
  expect(request.batch?.snapshots ?? []).toEqual([]);
  expect(bytesOf(request)).toBeLessThan(ACTION_LIMIT);
});

it("saves a journal whole when it has more records than the API takes", async () => {
  // Arrange
  const { controller, ports, large } = beforeTheMark("");
  const records = Array.from({ length: 1001 }, (_, index) => ({
    v: 1,
    seq: index + 1,
    timestamp: index + 1,
    op: 0,
    payload: { target: "/title", value: `${index}` },
  }));
  const last = { ...fixture.base, title: "1000" };

  // Act
  controller.edit(large(last), records);
  await controller.flush();

  // Assert
  const [request] = ports.send.mock.lastCall!;
  expect(request.batch).toBeUndefined();
  expect(request.jsonData).toBe(large(last));
});

it("encodes a small survey only to hash it", async () => {
  // Arrange
  const { controller, large } = beforeTheMark("");
  const encode = vi.spyOn(TextEncoder.prototype, "encode");

  // Act
  controller.edit(large(fixture.terminal), fixture.records);
  await controller.flush();

  // Assert
  expect(encode).toHaveBeenCalledOnce();
  encode.mockRestore();
});

it("keeps the journal, with its snapshot, of a survey that fits", async () => {
  // Arrange
  const { controller, ports, large } = beforeTheMark("é".repeat(1_000_000));
  controller.edit(large(fixture.terminal), fixture.records);

  // Act
  await controller.flush();

  // Assert
  const [request] = ports.send.mock.lastCall!;
  expect(request.batch?.records).toEqual(fixture.records);
  expect(request.batch?.snapshots).toHaveLength(1);
});
