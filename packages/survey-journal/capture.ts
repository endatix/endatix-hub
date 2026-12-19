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

function guardRecorder(recorder: JournalRecorder) {
  // A recorder exception escaping into Creator leaves the undo transaction open.
  // SurveyJS does not expose this callback publicly; guard it before dispatch.
  // A JSON tab apply reaches the recorder too, which answers it with a full snapshot.
  const handler = recorder as unknown as {
    onCreatorModified(event: ModifiedEvent): void;
  };
  const original = handler.onCreatorModified.bind(handler);
  let resync = false;
  const snapshot = () => {
    try {
      recorder.snapshot();
      resync = false;
    } catch {
      resync = true; // Retried on the next change, so the journal does not keep a gap.
    }
  };
  handler.onCreatorModified = (event) => {
    if (resync) return snapshot();
    try {
      original(event);
    } catch {
      snapshot();
    }
  };
}

function upsert(pending: IJournalRecord[], record: IJournalRecord) {
  // Each flush clears the recorder, so a record it rewrites is always still pending.
  const at = pending.findIndex((entry) => entry.seq === record.seq);
  if (at < 0) pending.push(record);
  else pending[at] = record;
}

function emissionBuffer(
  creator: SurveyCreatorModel,
  recorder: JournalRecorder,
  onRecord: OnRecord,
  startSeq: number,
) {
  let pending: IJournalRecord[] = [];
  let scheduled = false;
  let closed = false;
  const flush = () => {
    scheduled = false;
    if (closed || !pending.length) return;
    const records = pending;
    pending = [];
    try {
      onRecord(records, JSON.stringify(creator.JSON));
    } catch (error) {
      pending = records.concat(pending);
      throw error;
    }
    recorder.clear();
  };
  const scheduledFlush = () => {
    try {
      flush();
    } catch {
      // The batch stays pending and goes out with the next change or on detach.
    }
  };
  const capture = (
    _: JournalRecorder,
    { record }: { record: IJournalRecord },
  ) => {
    if (!scheduled) queueMicrotask(scheduledFlush);
    scheduled = true;
    const copy = structuredClone(record);
    copy.seq += startSeq;
    upsert(pending, copy);
  };
  // A detach that threw has reported its batch to the caller; nothing is delivered after it.
  const close = () => {
    closed = true;
    pending = [];
  };
  return { capture, flush, close };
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
  const buffer = emissionBuffer(creator, recorder, onRecord, startSeq);
  const { capture } = buffer;
  recorder.onRecordAdded.add(capture);
  recorder.onRecordChanged.add(capture);
  return {
    detach() {
      try {
        buffer.flush();
      } finally {
        recorder.onRecordAdded.remove(capture);
        recorder.onRecordChanged.remove(capture);
        recorder.dispose();
        buffer.close();
      }
    },
    snapshot() {
      recorder.snapshot();
      buffer.flush();
    },
  };
}
