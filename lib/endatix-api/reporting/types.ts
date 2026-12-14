/** Whether a form's reporting rows are whole, as `reporting/locales` reports it. Only `complete` exports. */
export interface RebuildReadiness {
  state: "complete" | "running" | "incomplete";
  rebuildId?: string | number | null;
  processed?: number | null;
  failureReason?: RebuildFailureReason | null;
  failed?: number | null;
  traceId?: string | null;
  resumable?: boolean | null;
}

export type RebuildFailureReason = "stopped" | "submissionsFailed";

export interface FormSchemaLocalesResponse {
  formId: string;
  locales: string[];
  /** Absent from an API that predates server-kept rebuilds. */
  rebuild?: RebuildReadiness;
}

export type StartRebuildRequest = {
  /** A Full recompile: replaces the schema and deletes the form's rows. Both scopes. */
  replace?: boolean;
  /** Which submissions an ordinary rebuild flattens; the API defaults to both. A replace names both. */
  scopes?: Array<"completed" | "incomplete">;
};

/** One reporting rebuild as the API keeps it; `queued` and `running` are unfinished. */
export interface ReportingRebuildView {
  rebuildId: string | number;
  mode?: { replace: boolean; force: boolean; scopes: string[] };
  status: "queued" | "running" | "completed" | "failed";
  failureReason: RebuildFailureReason | null;
  progress: {
    scope: string;
    processed: number;
    skipped: number;
    failed: number;
  };
  failedSubmissionIds: Array<string | number>;
  traceId: string | null;
  resumable: boolean;
}

export interface BackfillSubmissionsRequest {
  batchSize?: number;
  afterSubmissionId?: string;
  force?: boolean;
  completionScope?: "completed" | "incomplete";
}

export interface BackfillSubmissionsResponse {
  formId: string;
  scanned: number;
  processed: number;
  skipped: number;
  failed: number;
  hasMore: boolean;
  nextAfterSubmissionId?: string | null;
  failedSubmissionIds: string[];
}

export interface PrepareReportingExportSummary {
  processed: number;
  skipped: number;
  failed: number;
}
