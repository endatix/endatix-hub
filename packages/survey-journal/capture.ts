import type { ModifiedEvent, SurveyCreatorModel } from "survey-creator-core";
import {
  JournalRecorder,
  type IJournalRecord,
} from "survey-creator-core/collaboration";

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

function guardRecorder(recorder: JournalRecorder) {
  // A recorder exception escaping into Creator leaves the undo transaction open.
  // SurveyJS does not expose this callback publicly; guard it before dispatch.
  // A JSON tab apply reaches the recorder too, which answers it with a full snapshot.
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

function upsert(pending: IJournalRecord[], record: IJournalRecord) {
  // Each flush clears the recorder, so a record it rewrites is always still pending.
  const at = pending.findIndex((entry) => entry.seq === record.seq);
  if (at < 0) pending.push(record);
  else pending[at] = record;
}

type EmissionSource = {
  creator: SurveyCreatorModel;
  recorder: JournalRecorder;
  onRecord: OnRecord;
  startSeq: number;
};

class EmissionBuffer {
  private pending: IJournalRecord[] = [];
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
    upsert(this.pending, copy);
  };

  /** Delivers the pending records; on a throw they stay pending and the error propagates. */
  flush() {
    this.scheduled = false;
    if (this.closed || !this.pending.length) return;
    const records = this.pending;
    this.pending = [];
    const { creator, recorder, onRecord } = this.source;
    try {
      onRecord(records, JSON.stringify(creator.JSON));
    } catch (error) {
      this.pending = records.concat(this.pending);
      throw error;
    }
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

function detacher(recorder: JournalRecorder, buffer: EmissionBuffer) {
  return () => {
    try {
      buffer.flush();
    } finally {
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
  return {
    detach: detacher(recorder, buffer),
    snapshot() {
      recorder.snapshot();
      buffer.flush();
    },
  };
}
