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
  edit(jsonData: string, records: LocalEdit["records"]): void;
}

export interface CreatorJournal {
  /** Shows a document the autosave already holds, such as the server head or the local copy. */
  load(jsonData: string): void;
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
    onlySnapshots(records) &&
    canonicalSurvey(jsonData) === canonicalSurvey(target.localDocument)
  );
}

function feed(target: JournalTarget) {
  return (records: IJournalRecord[], jsonData: string) => {
    if (holdsAlready(target, records, jsonData)) return;
    target.edit(jsonData, records as unknown as LocalEdit["records"]);
  };
}

/**
 * Feeds the designer's edits to the autosave, continuing the seqs the queue already stored.
 * `show` puts a document on the canvas; the host binds it to its canvas JSON owner (`useLoadedSurvey`).
 */
export function attachCreatorJournal(
  creator: SurveyCreatorModel,
  target: JournalTarget,
  show: (jsonData: string) => void,
): CreatorJournal {
  const capture = captureJournal(creator, feed(target), {
    startSeq: target.lastSeq,
  });
  return {
    load(jsonData) {
      show(jsonData);
      capture.snapshot();
    },
    detach: capture.detach,
  };
}
