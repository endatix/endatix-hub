import { z } from "zod";
import { isFormVersion } from "@/lib/utils/type-validators";

/** `GET /forms/{formId}/draft` and the draft a `PUT` or `DELETE` returns. Int64 values arrive as strings. */
export const formDraftSchema = z.object({
  version: z.string().refine(isFormVersion),
  baselineToken: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullish(),
  liveTargetToken: z.string().nullish(),
  jsonData: z.string(),
  contentHash: z.string(),
  activeNumber: z.int().nullish(),
  hasUnpublishedChanges: z.boolean(),
  lastModifiedAt: z.string().nullish(),
  lastModifiedBy: z
    .object({
      kind: z.enum(["user", "system"]),
      userId: z.string().nullish(),
    })
    .nullish(),
  recordsSinceSnapshot: z.int().nonnegative(),
});

export type FormDraft = z.infer<typeof formDraftSchema>;

type JsonValue = z.infer<ReturnType<typeof z.json>>;

/** The complete survey after a one-based interior record offset of an autosave batch. */
export interface DraftSnapshot {
  afterRecord: number;
  jsonData: string;
}

/** The body of `PATCH /forms/{formId}/draft`: one editor save. */
export interface DraftJournalBatch {
  saveNo: number;
  clientSessionId: string;
  records: readonly Record<string, JsonValue>[];
  jsonData: string;
  contentHash: string;
  snapshots?: readonly DraftSnapshot[];
}

/** The reply to an autosave batch; it does not return the survey. */
export interface DraftAcknowledgement {
  version: string;
  contentHash: string;
  saveNo: number;
  recordsSinceSnapshot: number;
}

/** One change from the live survey to the draft. Absent fields are not carried; JSON null is `null`. */
export interface DraftChange {
  kind: "added" | "removed" | "changed" | "moved";
  path: string;
  before?: unknown;
  after?: unknown;
  predecessorBefore?: string;
  predecessorAfter?: string;
}

/** `GET /forms/{formId}/draft/diff?against=published`. Both texts are absent when nothing changed. */
export interface DraftComparison {
  publishedNumber: number | null;
  changes: DraftChange[];
  publishedJson?: string;
  draftJson?: string;
  liveTargetToken?: string | null;
  baselineToken?: string | null;
}

/** A comparison with the draft's `ETag`, as sent (quoted). */
export interface VersionedDraftComparison extends DraftComparison {
  eTag: string | null;
}

/** The live version the author reviewed before discarding, from a draft or comparison read. */
export interface ReviewedLiveTarget {
  publishedNumber: number;
  liveTargetToken: string;
}
