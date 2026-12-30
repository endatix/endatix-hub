import { z } from "zod";
import { isFormVersion } from "@/lib/utils/type-validators";
import { openEnum } from "../shared/open-enum";
import { draftTokenSchema } from "./draft-observation";

/** `GET /forms/{formId}/draft` and the draft a `PUT` or `DELETE` returns. Int64 values arrive as strings. */
export const formDraftSchema = z.object({
  version: z.string().refine(isFormVersion),
  baselineToken: draftTokenSchema.nullish(),
  liveTargetToken: draftTokenSchema.nullish(),
  jsonData: z.string(),
  contentHash: z.string(),
  activeNumber: z.int().nullish(),
  hasUnpublishedChanges: z.boolean(),
  lastModifiedAt: z.string().nullish(),
  lastModifiedBy: z
    .object({
      kind: z.string(),
      userId: z.string().nullish(),
    })
    .nullish(),
  /** Their display name, or email without one. Absent on a write's reply and when the system saved it. */
  lastModifiedByName: z.string().nullish(),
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
export const draftAcknowledgementSchema = z.object({
  version: z.string().refine(isFormVersion),
  contentHash: z.string(),
  saveNo: z.int().nonnegative(),
  recordsSinceSnapshot: z.int().nonnegative(),
});

export type DraftAcknowledgement = z.infer<typeof draftAcknowledgementSchema>;

/** One change from the live survey to the draft. Absent fields are not carried; JSON null is `null`. */
export const draftChangeSchema = z.object({
  kind: z.enum(["added", "removed", "changed", "moved"]),
  path: z.string(),
  before: z.unknown().optional(),
  after: z.unknown().optional(),
  predecessorBefore: z.string().optional(),
  predecessorAfter: z.string().optional(),
});

export type DraftChange = z.infer<typeof draftChangeSchema>;

/** `GET /forms/{formId}/draft/diff?against=published`. Both texts are absent when nothing changed. */
export const draftComparisonSchema = z.object({
  publishedNumber: z.int().nullable(),
  changes: z.array(draftChangeSchema),
  publishedJson: z.string().optional(),
  draftJson: z.string().optional(),
  liveTargetToken: draftTokenSchema.nullish(),
  baselineToken: draftTokenSchema.nullish(),
});

export type DraftComparison = z.infer<typeof draftComparisonSchema>;

/** A comparison with the draft's `ETag`, as sent (quoted): the Version a guarded discard sends back. */
export interface VersionedDraftComparison extends DraftComparison {
  eTag: string;
}

/** The live version the author reviewed before discarding, from a draft or comparison read. */
export interface ReviewedLiveTarget {
  publishedNumber: number;
  liveTargetToken: string;
}

/** One finding of a draft check, keyed by code and location. Draft checks carry no review token. */
export const formCheckFindingSchema = z.object({
  key: z.string(),
  code: z.string(),
  severity: z.string(),
  blocking: z.boolean(),
  requiresAck: z.boolean(),
  message: z.string(),
  path: z.object({
    page: z.string().nullish(),
    element: z.string().nullish(),
    choice: z.string().nullish(),
    property: z.string().nullish(),
  }),
  data: z.unknown().optional(),
  origin: z.string(),
});

export type FormCheckFinding = z.infer<typeof formCheckFindingSchema>;

/** `POST /forms/{formId}/draft/checks`: the server's checks on the saved draft, not on unsaved editor text. */
export const formCheckReportSchema = z.object({
  draftVersion: z.string().refine(isFormVersion),
  baselineToken: draftTokenSchema.nullish(),
  contentHash: z.string(),
  outcome: openEnum<"pass" | "warn" | "block">(),
  findings: z.array(formCheckFindingSchema),
});

export type FormCheckReport = z.infer<typeof formCheckReportSchema>;
