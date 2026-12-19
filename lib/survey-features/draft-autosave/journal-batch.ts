import type { IJournalRecord } from "survey-creator-core/collaboration";
import {
  SECURE_CONNECTION_REQUIRED,
  writerHash,
} from "@endatix/survey-journal/hash";
import { journalPeriod, type CandidateGroup } from "./queue-edit";
import type {
  DraftJournalBatch,
  DraftSnapshot,
  FormDraft,
} from "@/lib/endatix-api/forms/draft-types";

export type LocalEdit = Pick<
  DraftJournalBatch,
  "saveNo" | "jsonData" | "records"
> & {
  groups?: CandidateGroup[];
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

type CheckpointReplay =
  typeof import("@endatix/survey-journal/replay").verifiedCheckpoints;
type ReplayContext = { records: IJournalRecord[]; replay: CheckpointReplay };

// Each replay ends in a terminal check, so a group with no interior offset is not replayed.
function interiorSnapshots(
  group: CandidateGroup,
  offsets: number[],
  context: ReplayContext,
): DraftSnapshot[] {
  const relative = offsets
    .filter((offset) => group.start < offset && offset < group.end)
    .map((offset) => offset - group.start);
  if (!relative.length) return [];
  const records = context.records.slice(group.start, group.end);
  return context
    .replay({ base: group.before, terminal: group.after }, records, relative)
    .map((point) => ({
      ...point,
      afterRecord: group.start + point.afterRecord,
    }));
}

function groupSnapshots(
  group: CandidateGroup,
  offsets: number[],
  context: ReplayContext,
): DraftSnapshot[] {
  const snapshots = interiorSnapshots(group, offsets, context);
  if (offsets.includes(group.end))
    snapshots.push({ afterRecord: group.end, jsonData: group.after });
  return snapshots;
}

async function captureSnapshots(
  edit: LocalEdit,
  base: string,
  offsets: number[],
): Promise<DraftSnapshot[]> {
  if (!offsets.length) return [];
  const { verifiedCheckpoints: replay } =
    await import("@endatix/survey-journal/replay");
  const records = edit.records as unknown as IJournalRecord[];
  const context = { records, replay };
  const groups = edit.groups ?? [];
  const snapshots = groups.flatMap((group) =>
    groupSnapshots(group, offsets, context),
  );
  if (snapshots.length === offsets.length) return snapshots;
  // A different remote cursor can require a prefix outside the retained candidates.
  return replay({ base, terminal: edit.jsonData }, records, offsets);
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
  const snapshots = await captureSnapshots(edit, base.jsonData, offsets);
  return {
    records: edit.records,
    saveNo: edit.saveNo,
    jsonData: edit.jsonData,
    clientSessionId,
    snapshots,
    contentHash: hash,
  };
}
