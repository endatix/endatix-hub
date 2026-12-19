import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { restartQueue, type DraftQueue } from "./draft-queue";
import type { LocalEdit } from "./journal-batch";
import { sameObservation } from "@/lib/endatix-api/forms/draft-observation";

type JournalRecords = LocalEdit["records"];

export interface CandidateGroup {
  start: number;
  end: number;
  before: string;
  after: string;
}

export function canResumeAt(queue: DraftQueue, remote: DraftQueue["base"]) {
  return (
    !queue.recovery &&
    (queue.base.version !== "0" || sameObservation(queue.base, remote)) &&
    (!queue.request || sameObservation(queue.request, remote)) &&
    queue.base.contentHash === remote.contentHash
  );
}

const seqOf = (record: JournalRecords[number]) => Number(record.seq);

/** Seq is unique and a delivered record never changes, so a seq already queued is a redelivery. */
export function unseenRecords(records: JournalRecords, lastSeq: number) {
  return records.filter((record) => seqOf(record) > lastSeq);
}

function highestSeq(records: JournalRecords, lastSeq: number) {
  return records.reduce(
    (highest, record) => Math.max(highest, seqOf(record)),
    lastSeq,
  );
}

export function journalPeriod(jsonData: string) {
  return new TextEncoder().encode(jsonData).byteLength > 500_000 ? 100 : 200;
}

function advance(cursor: number, count: number, period: number) {
  if (!count) return 0;
  return ((cursor >= period ? 0 : cursor) + count) % period;
}

function cursorBefore(queue: DraftQueue, previous?: LocalEdit) {
  const last = queue.edits.at(-1)?.cursor;
  if (last?.version === queue.base.version)
    return previous ? last.before : last.after;
  let cursor = queue.base.recordsSinceSnapshot;
  for (const prior of queue.edits) {
    if (prior === previous) break;
    cursor = advance(
      cursor,
      prior.records.length,
      prior.cursor?.period ?? journalPeriod(prior.jsonData),
    );
  }
  return cursor;
}

function containsCandidate(start: number, end: number, cursor: number) {
  return [100, 200].some((period) =>
    [0, cursor >= period ? 0 : cursor].some(
      (tail) =>
        Math.floor((tail + start) / period) < Math.floor((tail + end) / period),
    ),
  );
}

function captureCandidate(
  queue: DraftQueue,
  previous: LocalEdit | undefined,
  next: LocalEdit & { cursor: NonNullable<LocalEdit["cursor"]> },
) {
  const groups = previous?.groups ?? [];
  const start = previous?.records.length ?? 0;
  const end = next.records.length;
  if (!containsCandidate(start, end, next.cursor.before)) return groups;
  const before = queue.edits.at(-1)?.jsonData ?? queue.base.jsonData;
  return [...groups, { start, end, before, after: next.jsonData }];
}

type PlacedEdit = LocalEdit & { cursor: NonNullable<LocalEdit["cursor"]> };

type Change = Pick<LocalEdit, "jsonData" | "records">;

function nextEdit(
  queue: DraftQueue,
  previous: LocalEdit | undefined,
  { jsonData, records }: Change,
): PlacedEdit {
  const before = cursorBefore(queue, previous);
  const period = journalPeriod(jsonData);
  const combined = previous ? [...previous.records, ...records] : records;
  const after = advance(before, combined.length, period);
  const cursor = { version: queue.base.version, before, after, period };
  const saveNo = previous?.saveNo ?? queue.next;
  return { saveNo, jsonData, records: combined, cursor };
}

export function queueEdit(
  queue: DraftQueue,
  jsonData: string,
  records: JournalRecords,
): DraftQueue {
  const edits = [...queue.edits];
  const merge = mergeable(edits.at(-1), queue.sealed, records);
  const previous = merge ? edits.pop() : undefined;
  const next = nextEdit(queue, previous, { jsonData, records });
  edits.push({ ...next, groups: captureCandidate(queue, previous, next) });
  const lastSeq = highestSeq(records, queue.lastSeq);
  return { ...queue, edits, next: next.saveNo + 1, lastSeq };
}

/** The queue after the author chose a side of a conflict or a recovery. */
export function resolvedQueue(
  queue: DraftQueue,
  remote: FormDraft,
  keepLocal: boolean,
): DraftQueue {
  const empty = restartQueue(queue, remote);
  if (!keepLocal) return empty;
  if (canResumeAt(queue, remote)) return { ...queue, base: remote };
  const local = queue.edits.at(-1)?.jsonData;
  const json = local ?? remote.jsonData;
  const replacement =
    json === remote.jsonData ? empty : queueEdit(empty, json, []);
  return { ...replacement, rawText: queue.rawText };
}

function mergeable(
  last: LocalEdit | undefined,
  sealed: number,
  records: JournalRecords,
) {
  return (
    last &&
    last.saveNo > sealed &&
    Boolean(last.records.length) === Boolean(records.length)
  );
}
