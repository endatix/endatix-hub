import "server-only";

import type { EndatixApi } from "@/lib/endatix-api";
import type { ReportingRebuildView } from "@/lib/endatix-api/reporting/types";
import {
  ErrorType,
  Kind,
  Result,
  type Error as ResultError,
} from "@/lib/result";
import { LISTED_FAILED_SUBMISSIONS } from "../backfill-reporting-submissions.server";
import { toResult } from "@/lib/result/map-api-result-to-result";

export const REBUILD_IN_PROGRESS = "rebuild_in_progress";
const POLL_INTERVAL_MS = 2_000;
/** A rebuild that outlives this stays on the server; the export window reports it as running. */
const MAX_WAIT_MS = 10 * 60_000;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const isUnfinished = (rebuild: ReportingRebuildView) =>
  rebuild.status === "queued" || rebuild.status === "running";

/** A read that fails this many times in a row ends the follow; one blip does not. */
const MAX_READ_FAILURES = 3;

const stillRunning: ResultError = {
  kind: Kind.Error,
  errorType: ErrorType.Error,
  statusCode: 408,
  message:
    "The reporting rebuild is still running on the server. Check back, or reopen export when it has finished.",
};

const superseded: ResultError = {
  kind: Kind.Error,
  errorType: ErrorType.Error,
  statusCode: 409,
  message:
    "Another rebuild started after this one, so its result is not shown here. Reopen export to see where the form stands.",
};

/** A permanent client error will not clear by asking again; a timeout, a rate limit or a server error may. */
const isPermanent = (failure: ResultError) => {
  const status = failure.statusCode;
  return (
    status !== undefined &&
    status >= 400 &&
    status < 500 &&
    status !== 408 &&
    status !== 429
  );
};

/**
 * Polls `rebuilds/current` until the rebuild this request started or joined finishes, one way or the other.
 * `current` is the form's latest rebuild, so a different id means a newer rebuild has taken over: it is never
 * adopted as ours. Without a known id, the first one read is the one followed.
 */
export async function followRebuild(
  api: EndatixApi,
  formId: string,
  startedId?: string,
): Promise<Result<ReportingRebuildView>> {
  const deadline = Date.now() + MAX_WAIT_MS;
  let followed = startedId;
  let failedReads = 0;
  while (Date.now() < deadline) {
    const current = toResult(await api.reporting.getCurrentRebuild(formId), {
      fallbackMessage: "Failed to read the reporting rebuild.",
    });
    failedReads = Result.isError(current) ? failedReads + 1 : 0;
    if (Result.isError(current) && isPermanent(current)) return current;
    if (failedReads >= MAX_READ_FAILURES) return current;
    if (Result.isSuccess(current)) {
      followed ??= String(current.value.rebuildId);
      if (String(current.value.rebuildId) !== followed) return superseded;
      if (!isUnfinished(current.value)) return current;
    }
    await pause(POLL_INTERVAL_MS);
  }
  return stillRunning;
}

const missingRows = (failed: number) =>
  failed === 0
    ? "The reporting rebuild did not finish preparing every submission. Rebuild again to retry."
    : `${failed} ${failed === 1 ? "submission" : "submissions"} could not be prepared and ${failed === 1 ? "is" : "are"} missing from the export. Rebuild again to retry.`;

/** The reader's reason a finished rebuild left the export incomplete; null when it completed. */
export function rebuildFailure(rebuild: ReportingRebuildView) {
  if (rebuild.status !== "failed") return null;
  const { failed } = rebuild.progress;
  const stopped = rebuild.failureReason === "stopped";
  return {
    kind: Kind.Error,
    errorType: ErrorType.Error,
    message: stopped
      ? "The reporting rebuild stopped before it finished. Rebuild again to continue."
      : missingRows(failed),
    ...(!stopped && { partial: true as const }),
    ...(failed > 0 && {
      failed,
      failedSubmissionIds: rebuild.failedSubmissionIds
        .slice(0, LISTED_FAILED_SUBMISSIONS)
        .map(String),
    }),
    ...(rebuild.traceId && { traceId: rebuild.traceId }),
  } satisfies ResultError & Record<string, unknown>;
}
