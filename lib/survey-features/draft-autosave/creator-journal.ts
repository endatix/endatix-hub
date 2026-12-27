import type { SurveyCreatorModel } from "survey-creator-core";
import {
  JournalOp,
  type IJournalRecord,
} from "survey-creator-core/collaboration";
import { captureJournal } from "@endatix/survey-journal";
import { canonicalSurvey } from "@endatix/survey-journal/hash";
import type { LocalEdit } from "./journal-batch";

/** The part of `DraftAutosave` a designer's journal feeds. */
export interface JournalTarget {
  readonly lastSeq: number;
  readonly localDocument: string;
  /** While the author must choose a draft it queues nothing, but keeps what the canvas shows. */
  readonly editingPaused?: boolean;
  edit(jsonData: string, records: LocalEdit["records"]): void;
}

export interface CreatorJournal {
  /** Puts another version on the canvas and records it as an edit, such as an assistant's answer. */
  load(jsonData: string): void;
  /**
   * Shows a document the autosave already holds, such as the server head or the local copy. It is
   * never an edit, also when Creator does not project every stored value.
   */
  show(jsonData: string): void;
  /** Records the canvas as it is, for a change that Creator does not announce. */
  sync(): void;
  detach(): void;
}

function onlySnapshots(records: IJournalRecord[]) {
  return records.every((record) => record.op === JournalOp.FullSnapshot);
}

/**
 * A whole-document snapshot of what the autosave already holds adds nothing to replay,
 * so it is not queued: loading the server head never starts a save.
 */
function holdsAlready(
  target: JournalTarget,
  records: IJournalRecord[],
  jsonData: string,
) {
  return (
    !target.editingPaused &&
    onlySnapshots(records) &&
    canonicalSurvey(jsonData) === canonicalSurvey(target.localDocument)
  );
}

/** The canvas a journal is attached to, and what its projection alone cannot say. */
export interface CanvasSource {
  /** Puts a document on the canvas. */
  show(jsonData: string): void;
  /**
   * The whole survey, when the canvas does not project all of it (after an image conversion).
   * It is saved whole: a journal cannot replay values that Creator does not know. A throw means
   * that the edits cannot be matched to it, and nothing is queued.
   */
  wholeSurvey?(): object | undefined;
  /** Edits cannot be saved, or can again (`undefined`). The next edit tries the whole survey. */
  onBlocked?(error: unknown): void;
}

function feedWhole(target: JournalTarget, survey: object) {
  const whole = JSON.stringify(survey);
  // Undo can take a paused canvas back to the queued survey, after another one was kept.
  if (
    target.editingPaused ||
    canonicalSurvey(whole) !== canonicalSurvey(target.localDocument)
  )
    target.edit(whole, []);
}

function feed(target: JournalTarget, source: CanvasSource) {
  return (records: IJournalRecord[], jsonData: string) => {
    let whole: object | undefined;
    try {
      whole = source.wholeSurvey?.();
    } catch (error) {
      source.onBlocked?.(error);
      return;
    }
    source.onBlocked?.(undefined);
    if (whole) feedWhole(target, whole);
    else if (!holdsAlready(target, records, jsonData))
      target.edit(jsonData, records as unknown as LocalEdit["records"]);
  };
}

/**
 * Feeds the designer's edits to the autosave, continuing the seqs the queue already stored.
 * The host binds `source` to its canvas JSON owner (`showSurvey`).
 */
export function attachCreatorJournal(
  creator: SurveyCreatorModel,
  target: JournalTarget,
  source: CanvasSource,
): CreatorJournal {
  const record = feed(target, source);
  let isHeld = false;
  const capture = captureJournal(
    creator,
    (records, jsonData) => {
      if (!isHeld) record(records, jsonData);
    },
    { startSeq: target.lastSeq },
  );
  return {
    load(jsonData) {
      source.show(jsonData);
      capture.snapshot();
    },
    show(jsonData) {
      isHeld = true;
      try {
        source.show(jsonData);
        capture.snapshot();
      } finally {
        isHeld = false;
      }
    },
    sync: capture.snapshot,
    detach: capture.detach,
  };
}
