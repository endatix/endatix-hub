import type { ModifiedEvent, SurveyCreatorModel } from "survey-creator-core";
import {
  JournalRecorder,
  type IJournalRecord,
} from "survey-creator-core/collaboration";
import { inActionOrder, watchUndoSteps, type OnUndoStep } from "./undo-steps";

type OnRecord = (records: IJournalRecord[], jsonData: string) => void;

export type CaptureOptions = {
  /** The last seq the consumer stored for this draft; records continue after it. */
  startSeq?: number;
};

export type JournalCapture = {
  /** Delivers what is pending, then stops recording. A second call does nothing. */
  detach(): void;
  /** Records the whole document and delivers it now. Call it after assigning `creator.JSON`. */
  snapshot(): void;
};

/** Snapshots the whole document; a failed attempt is retried on the next change. */
function fallbackSnapshot(recorder: JournalRecorder) {
  let failed = false;
  const snapshot = () => {
    try {
      recorder.snapshot();
      failed = false;
    } catch {
      failed = true;
    }
  };
  return { snapshot, failed: () => failed };
}

// A recorder exception escaping into Creator leaves the undo transaction open.
// SurveyJS does not expose this callback publicly; guard it before dispatch.
// A JSON tab apply reaches the recorder too, which answers it with a full snapshot.
function guardRecorder(recorder: JournalRecorder) {
  const handler = recorder as unknown as {
    onCreatorModified(event: ModifiedEvent): void;
  };
  const original = handler.onCreatorModified.bind(handler);
  const fallback = fallbackSnapshot(recorder);
  handler.onCreatorModified = (event) => {
    if (fallback.failed()) {
      fallback.snapshot();
      return;
    }
    try {
      original(event);
    } catch {
      fallback.snapshot();
    }
  };
}

/** Returns true when the record is new, false when it rewrites a pending one. */
function upsert(pending: IJournalRecord[], record: IJournalRecord) {
  // Each flush clears the recorder, so a record it rewrites is always still pending.
  const at = pending.findIndex((entry) => entry.seq === record.seq);
  if (at < 0) pending.push(record);
  else pending[at] = record;
  return at < 0;
}

/** The seqs of the records one undo step added, in Creator's notification order. */
type Group = { seqs: Set<number>; isUndo: boolean };

/** Delivers each group in action order; its records keep the seqs of the slots they take. */
function deliveryOrder(pending: readonly IJournalRecord[], groups: Group[]) {
  const delivered = [...pending];
  for (const { seqs, isUndo } of groups) {
    const slots = delivered.flatMap((record, slot) =>
      seqs.has(record.seq) ? [slot] : [],
    );
    const ordered = inActionOrder(
      slots.map((slot) => delivered[slot]),
      isUndo,
    );
    slots.forEach((slot, at) => {
      delivered[slot] = { ...ordered[at], seq: pending[slot].seq };
    });
  }
  return delivered;
}

type EmissionSource = {
  creator: SurveyCreatorModel;
  recorder: JournalRecorder;
  onRecord: OnRecord;
  startSeq: number;
};

class EmissionBuffer {
  private pending: IJournalRecord[] = [];
  private groups: Group[] = [];
  private group: Group | undefined;
  private scheduled = false;
  private closed = false;

  constructor(private readonly source: EmissionSource) {}

  readonly capture = (
    _: JournalRecorder,
    { record }: { record: IJournalRecord },
  ) => {
    if (!this.scheduled) queueMicrotask(this.scheduledFlush);
    this.scheduled = true;
    const copy = structuredClone(record);
    copy.seq += this.source.startSeq;
    if (upsert(this.pending, copy)) this.group?.seqs.add(copy.seq);
  };

  /** A step that adds one record needs no reordering, so only larger ones are kept. */
  readonly captureStep: OnUndoStep = (isUndo, notify) => {
    const outer = this.group;
    const group = { seqs: new Set<number>(), isUndo };
    this.group = group;
    try {
      // A throw skips the push below: that step goes out in Creator's order, as before #1723.
      notify();
    } finally {
      this.group = outer;
    }
    if (group.seqs.size > 1) this.groups.push(group);
  };

  /** Delivers the pending records; on a throw they stay pending and the error propagates. */
  flush() {
    this.scheduled = false;
    if (this.closed || !this.pending.length) return;
    const records = this.pending;
    this.pending = [];
    const { creator, recorder, onRecord } = this.source;
    try {
      onRecord(
        deliveryOrder(records, this.groups),
        JSON.stringify(creator.JSON),
      );
    } catch (error) {
      this.pending = records.concat(this.pending);
      throw error;
    }
    this.groups = [];
    recorder.clear();
  }

  /** A detach that threw has reported its batch to the caller; nothing is delivered after it. */
  close() {
    this.closed = true;
    this.pending = [];
  }

  private readonly scheduledFlush = () => {
    try {
      this.flush();
    } catch {
      // The batch stays pending and goes out with the next change or on detach.
    }
  };
}

function detacher(
  recorder: JournalRecorder,
  buffer: EmissionBuffer,
  unwatch: () => void,
) {
  return () => {
    try {
      buffer.flush();
    } finally {
      unwatch();
      recorder.onRecordAdded.remove(buffer.capture);
      recorder.onRecordChanged.remove(buffer.capture);
      recorder.dispose();
      buffer.close();
    }
  };
}

/**
 * Seq is unique within one attach, and continues from `startSeq` across attaches.
 * Records are never revised once delivered: a consumer can store them keyed by seq.
 */
export function captureJournal(
  creator: SurveyCreatorModel,
  onRecord: OnRecord,
  { startSeq = 0 }: CaptureOptions = {},
): JournalCapture {
  const recorder = new JournalRecorder(creator);
  guardRecorder(recorder);
  const buffer = new EmissionBuffer({ creator, recorder, onRecord, startSeq });
  recorder.onRecordAdded.add(buffer.capture);
  recorder.onRecordChanged.add(buffer.capture);
  const unwatch = watchUndoSteps(creator, buffer.captureStep);
  return {
    detach: detacher(recorder, buffer, unwatch),
    snapshot() {
      recorder.snapshot();
      buffer.flush();
    },
  };
}
