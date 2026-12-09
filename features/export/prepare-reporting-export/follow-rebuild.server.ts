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

const stillRunning: ResultError = {
  kind: Kind.Error,
  errorType: ErrorType.Error,
  message:
    "The reporting rebuild is still running on the server. Reopen export when it has finished.",
};

/** Polls `rebuilds/current` until the form's rebuild finishes, one way or the other. */
export async function followRebuild(
  api: EndatixApi,
  formId: string,
): Promise<Result<ReportingRebuildView>> {
  const deadline = Date.now() + MAX_WAIT_MS;
  while (Date.now() < deadline) {
    const current = toResult(await api.reporting.getCurrentRebuild(formId), {
      fallbackMessage: "Failed to read the reporting rebuild.",
    });
    if (Result.isError(current) || !isUnfinished(current.value)) return current;
    await pause(POLL_INTERVAL_MS);
  }
  return stillRunning;
}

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
      : `${failed} submissions could not be prepared and are missing from the export. Rebuild again to retry them.`,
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
