import type { IJournalRecord } from "survey-creator-core/collaboration";
import {
  SECURE_CONNECTION_REQUIRED,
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

/** A save this device cannot prepare: hashing needs Web Crypto, which only a secure page has. Its message is for the author. */
export class SaveFailure extends Error {}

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
  const { verifiedCheckpoints } =
    await import("@endatix/survey-journal/replay");
  const records = edit.records as unknown as IJournalRecord[];
  return verifiedCheckpoints(
    { base, terminal: edit.jsonData },
    records,
    offsets,
  );
}

// Only the missing secure context is the author's to fix; any other failure goes to recovery.
async function contentHash(jsonData: string) {
  try {
    return await writerHash(jsonData);
  } catch (error) {
    const insecure = (error as Error).message === SECURE_CONNECTION_REQUIRED;
    throw insecure ? new SaveFailure(SECURE_CONNECTION_REQUIRED) : error;
  }
}

export async function journalBatch(
  clientSessionId: string,
  edit: LocalEdit,
  base: Pick<FormDraft, "jsonData" | "recordsSinceSnapshot">,
): Promise<DraftJournalBatch> {
  const hash = await contentHash(edit.jsonData);
  const offsets = interiorOffsets(edit, base.recordsSinceSnapshot);
  const snapshots = await verifiedSnapshots(edit, base.jsonData, offsets);
  return {
    records: edit.records,
    saveNo: edit.saveNo,
    jsonData: edit.jsonData,
    clientSessionId,
    snapshots,
    contentHash: hash,
  };
}
