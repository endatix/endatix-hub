import { expect, it, vi } from "vitest";
import { DraftAutosave } from "../controller";
import { queueEdit } from "../queue-edit";

const base = {
  version: "0",
  jsonData: "{}",
  contentHash: "base",
  hasUnpublishedChanges: false,
  recordsSinceSnapshot: 0,
};

it("encodes at most one document per journal burst, independent of the offline backlog", () => {
  const encode = vi.spyOn(TextEncoder.prototype, "encode");
  let queue = DraftAutosave.empty(base);
  for (let i = 0; i < 401; i++) {
    queue = queueEdit(queue, JSON.stringify({ i }), [{ seq: i + 1 }]);
    queue = { ...queue, sealed: queue.next - 1 };
  }
  expect(queue.edits[199].cursor).toMatchObject({ before: 199, after: 0 });
  expect(encode.mock.calls.length).toBeLessThanOrEqual(401);
});

it("recomputes a projected boundary once when the acknowledged base cursor changes", () => {
  let queue = queueEdit(DraftAutosave.empty(base), '{"i":1}', [{ seq: 1 }]);
  queue = {
    ...queue,
    sealed: 1,
    base: { ...base, version: "505", recordsSinceSnapshot: 198 },
  };
  const next = queueEdit(queue, '{"i":2}', [{ seq: 2 }]);
  expect(next.edits[1].cursor).toMatchObject({
    version: "505",
    before: 199,
    after: 0,
  });
});
