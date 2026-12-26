import type { IJournalRecord } from "survey-creator-core/collaboration";
import {
  SecureConnectionRequiredError,
  writerHash,
} from "@endatix/survey-journal/hash";
import { journalPeriod } from "./queue-edit";
import type {
  DraftJournalBatch,
  DraftSnapshot,
  FormDraft,
} from "@/lib/endatix-api/forms/draft-types";

export type LocalEdit = Pick<
  DraftJournalBatch,
  "saveNo" | "jsonData" | "records"
> & {
  cursor?: { version: string; before: number; after: number; period: number };
};

/** A save this device cannot prepare right now; the queue is kept and a retry may succeed. Its message is for the author. */
export class SaveFailure extends Error {}

type Replay = typeof import("@endatix/survey-journal/replay");

// A chunk that fails to load (offline, or a deploy replaced it) is retryable, not a broken journal.
async function loadReplay(): Promise<Replay> {
  try {
    return await import("@endatix/survey-journal/replay");
  } catch {
    throw new SaveFailure(
      "Could not load the draft checker. Check your connection and retry.",
    );
  }
}

/** Loads it early: a Hub update removes the chunks of the build before it. A failure shows with the save. */
export function preloadReplay() {
  loadReplay().catch(() => {});
}

type Scheduler = { yield(): Promise<void> };

/** Lets pending input run before the replay takes the main thread. */
function yieldToMain(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: Scheduler }).scheduler;
  if (scheduler?.yield) return scheduler.yield();
  return new Promise((resolve) => setTimeout(resolve, 0));
}

const REPLAY_MARK = "draft-autosave:replay";

function interiorOffsets(edit: LocalEdit, tail: number) {
  const period = edit.cursor?.period ?? journalPeriod(edit.jsonData);
  const offsets = [];
  for (
    let n = period - (tail >= period ? 0 : tail);
    n < edit.records.length;
    n += period
  ) {
    offsets.push(n);
  }
  return offsets;
}

// The API stores records without replaying them, so every batch is replayed here once:
// the replay yields the interior snapshots and ends in the check that it reaches `jsonData`.
async function verifiedSnapshots(
  edit: LocalEdit,
  base: string,
  offsets: number[],
): Promise<DraftSnapshot[]> {
  const { verifiedCheckpoints } = await loadReplay();
  const records = edit.records as unknown as IJournalRecord[];
  await yieldToMain();
  performance.mark(`${REPLAY_MARK}:start`);
  try {
    return verifiedCheckpoints(
      { base, terminal: edit.jsonData },
      records,
      offsets,
    );
  } finally {
    performance.measure(REPLAY_MARK, `${REPLAY_MARK}:start`);
  }
}

// Only the missing secure context is the author's to fix; any other failure goes to recovery.
async function contentHash(jsonData: string) {
  try {
    return await writerHash(jsonData);
  } catch (error) {
    if (error instanceof SecureConnectionRequiredError)
      throw new SaveFailure(error.message);
    throw error;
  }
}

export async function journalBatch(
  clientSessionId: string,
  edit: LocalEdit,
  base: Pick<FormDraft, "jsonData" | "recordsSinceSnapshot">,
): Promise<Omit<DraftJournalBatch, "jsonData">> {
  const hash = await contentHash(edit.jsonData);
  const offsets = interiorOffsets(edit, base.recordsSinceSnapshot);
  const snapshots = await verifiedSnapshots(edit, base.jsonData, offsets);
  return {
    records: edit.records,
    saveNo: edit.saveNo,
    clientSessionId,
    snapshots,
    contentHash: hash,
  };
}
