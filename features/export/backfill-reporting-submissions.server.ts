import "server-only";

import type { EndatixApi } from "@/lib/endatix-api";
import type { BackfillSubmissionsRequest } from "@/lib/endatix-api/reporting/types";
import { Result, type Error as ResultError } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";

const DEFAULT_BATCH_SIZE = 100;
export const MAX_BACKFILL_BATCHES = 100;

export type BackfillRunSummary = {
  batches: number;
  processed: number;
  skipped: number;
  failed: number;
  failedSubmissionIds: string[];
  /** False when the batch cap stopped the run with submissions still left. */
  finished: boolean;
};

/** How many failed submission IDs a run keeps; `failed` still counts them all. */
export const LISTED_FAILED_SUBMISSIONS = 50;

/** The failed rows a stopped or partial run reports, when there are any. */
export type FailedRowList = { failed?: number; failedSubmissionIds?: string[] };

export function failedRowList(summary: BackfillRunSummary): FailedRowList {
  const { failed, failedSubmissionIds } = summary;
  return failed > 0 ? { failed, failedSubmissionIds } : {};
}

export function emptyBackfillSummary(): BackfillRunSummary {
  return {
    batches: 0,
    processed: 0,
    skipped: 0,
    failed: 0,
    failedSubmissionIds: [],
    finished: false,
  };
}

/** Adds one page's or one run's counts to `total`, listing failed IDs up to the limit. */
export function addToSummary(
  total: BackfillRunSummary,
  part: Omit<BackfillRunSummary, "finished">,
) {
  total.batches += part.batches;
  total.processed += part.processed;
  total.skipped += part.skipped;
  total.failed += part.failed;
  total.failedSubmissionIds = [
    ...total.failedSubmissionIds,
    ...part.failedSubmissionIds,
  ].slice(0, LISTED_FAILED_SUBMISSIONS);
}

/** The counts a reader can act on, as one sentence. */
export function formatBackfillCounts(summary: BackfillRunSummary) {
  return `${summary.processed} processed, ${summary.skipped} skipped, ${summary.failed} failed.`;
}

function interruptedPage(page: ResultError, summary: BackfillRunSummary) {
  if (!summary.batches) return page;
  return {
    ...page,
    message: `${page.message} Before the interruption: ${formatBackfillCounts(summary)}`,
    ...failedRowList(summary),
  };
}

/**
 * Pages through `POST …/submissions/backfill` until the API reports no more
 * submissions, or until {@link MAX_BACKFILL_BATCHES}. Hitting the cap is not an
 * error here: callers decide whether a partial run is acceptable.
 */
export async function backfillReportingSubmissions(
  api: EndatixApi,
  formId: string,
  options: Pick<BackfillSubmissionsRequest, "force" | "completionScope"> & {
    loggerName?: string;
  },
): Promise<Result<BackfillRunSummary>> {
  const summary = emptyBackfillSummary();
  let afterSubmissionId: string | undefined;

  while (summary.batches < MAX_BACKFILL_BATCHES) {
    const backfillResult = await api.reporting.backfillSubmissions(formId, {
      batchSize: DEFAULT_BATCH_SIZE,
      afterSubmissionId,
      force: options.force,
      completionScope: options.completionScope,
    });

    const page = toResult(backfillResult, {
      fallbackMessage: "Failed to backfill submissions.",
      logMessage: options.loggerName && "Failed to backfill submissions.",
      loggerName: options.loggerName,
    });
    if (Result.isError(page)) return interruptedPage(page, summary);

    addToSummary(summary, {
      ...page.value,
      batches: 1,
      failedSubmissionIds: page.value.failedSubmissionIds ?? [],
    });

    // Check for the end before the cap, so a run whose last page is batch
    // 100 counts as finished.
    const next = page.value.nextAfterSubmissionId;
    if (!page.value.hasMore || !next) {
      summary.finished = !page.value.hasMore;
      return Result.success(summary);
    }

    afterSubmissionId = String(next);
  }

  return Result.success(summary);
}
