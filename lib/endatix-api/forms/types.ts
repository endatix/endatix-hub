import type {
  AuditDateFilters,
  IPagedRequest,
  SortRequest,
} from "../shared/types";
import { z } from "zod";
import { isFormVersion } from "@/lib/utils/type-validators";

export const formDraftSchema = z.object({
  version: z.string().refine(isFormVersion),
  baselineToken: z.string().regex(/^[a-f0-9]{64}$/).nullish(),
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

export interface DraftJournalBatch {
  saveNo: number;
  clientSessionId: string;
  records: readonly Record<string, JsonValue>[];
  jsonData: string;
  contentHash: string;
  checkpoints?: readonly { afterRecord: number; jsonData: string }[];
}

export interface DraftAcknowledgement {
  version: string;
  contentHash: string;
  saveNo: number;
  recordsSinceSnapshot: number;
}

export interface FormCheckFinding {
  reviewToken?: string;
  group?: { key: string; title: string; affects: string[] } | null;
  key: string;
  code: string;
  severity: "error" | "warning" | "info";
  blocking: boolean;
  requiresAck: boolean;
  message: string;
  path: Partial<
    Record<"page" | "element" | "choice" | "property", string | null>
  >;
  origin: "hub" | "server";
  data?: unknown;
}

export interface FormCheckReport {
  draftVersion: string;
  baselineToken?: string | null;
  contentHash: string;
  outcome: "pass" | "warn" | "block";
  findings: FormCheckFinding[];
}

export interface FindingProof { key:string; reviewToken:string }

export interface StartPublicationRequest {
  partials: { policy: "keep_all" };
  acknowledgedFindings: readonly [];
  acknowledgedFindingProofs?: readonly FindingProof[];
  note?: string;
}

export interface DraftComparison {
  baselineToken?: string | null;
  liveTargetToken?: string | null;
  publishedNumber: number | null;
  changes: { kind: "added" | "removed" | "changed" | "moved"; path: string; before?: unknown; after?: unknown }[];
  publishedJson?: string;
  draftJson?: string;
}
export interface ReviewedLiveTarget {
  publishedNumber: number;
  liveTargetToken: string;
}
export interface VersionedDraftComparison extends DraftComparison {
  eTag: string | null;
}

export const publicationStatuses = [
  "queued", "checking", "refused", "committing", "published", "rolling_out", "completed", "failed",
] as const;

export interface FormPublication {
  mode?: "publish";
  baselineToken?: string | null;
  id: string;
  formId: string;
  draftVersion: string;
  status: (typeof publicationStatuses)[number];
  requestedAt: string;
  committedAt?: string | null;
  completedAt?: string | null;
  definitionId?: string | null;
  definitionNumber?: number | null;
  outcome?: "published" | "unchanged" | null;
  findings?: FormCheckReport | null;
  failureReason?: string | null;
}

/** A check cannot commit a definition. Its terminal `checked` result is not a publish success. */
export type FormPublicationCheck = Omit<FormPublication, "status" | "mode"> & {
  mode:"check";
  status: "queued" | "checking" | "checked" | "refused" | "failed";
};

export type FormListSortBy = "name" | "createdAt" | "modifiedAt";

export interface FormsListRequest
  extends IPagedRequest, SortRequest<FormListSortBy>, AuditDateFilters {
  search?: string;
  isEnabled?: boolean;
  isPublic?: boolean;
  /** Advanced filter expression when typed fields are not sufficient. */
  filter?: string;
  folderId?: string;
  themeId?: string;
  /** Computed: maps to filter folderId:null for unassigned forms. */
  unassignedOnly?: boolean;
}

export interface UpdateFormRequest {
  name?: string;
  isEnabled?: boolean;
  isPublic?: boolean;
  limitOnePerUser?: boolean;
  submissionTokenExpiryHours?: number | null;
  clearSubmissionTokenExpiryHours?: boolean;
  metadata?: string | null;
  themeId?: string | null;
  webHookSettingsJson?: string;
  folderId?: string | null;
  clearFolderId?: boolean;
}

/** Optional body for POST /public/forms/{formId}/access-tokens. */
export interface CreateFormAccessTokenRequest {
  token?: string;
  tokenType?: "AccessToken" | "SubmissionToken";
}

export interface FormAccessTokenResponse {
  token: string;
  expiresAtUtc: string;
}

/** Query for GET /public/forms/{formId}/access. */
export interface GetPublicFormAccessRequest {
  token?: string;
  tokenType?: "AccessToken" | "SubmissionToken";
  acceptLanguage?: string;
}

/** Response from GET /public/forms/{formId}/access. */
export interface PublicFormAccessResponse {
  formId: string;
  submissionId: string | null;
  formPermissions: string[];
  submissionPermissions: string[];
  limitOnePerUser: boolean;
  hasUserSubmitted: boolean;
  canStartNewSubmission: boolean;
  isRespondentTestMode: boolean;
  cachedAt: string;
  expiresAt: string;
  eTag: string;
}
export interface FormPdfSettings {
  version: string;
  pdf: { usesFormTheme: boolean };
}
