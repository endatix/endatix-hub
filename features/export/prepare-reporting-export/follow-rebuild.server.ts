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

type Follow = { followed?: string; failedReads: number };

/** What one read settles: the finished rebuild or the reason to stop, or null to ask again. */
function settle(
  current: Result<ReportingRebuildView>,
  follow: Follow,
): Result<ReportingRebuildView> | null {
  if (Result.isError(current)) {
    follow.failedReads += 1;
    const gaveUp = follow.failedReads >= MAX_READ_FAILURES;
    return isPermanent(current) || gaveUp ? current : null;
  }
  follow.failedReads = 0;
  follow.followed ??= String(current.value.rebuildId);
  if (String(current.value.rebuildId) !== follow.followed) return superseded;
  return isUnfinished(current.value) ? null : current;
}

const TIMED_OUT = Symbol("timed out");

/** The read's answer, or TIMED_OUT once the deadline passes; the server rebuild keeps running either way. */
async function withinDeadline<T>(read: Promise<T>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), Math.max(ms, 0));
  });
  try {
    return await Promise.race([read, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function poll(
  api: EndatixApi,
  formId: string,
  deadline: number,
  follow: Follow,
): Promise<Result<ReportingRebuildView>> {
  if (Date.now() >= deadline) return stillRunning;
  const read = await withinDeadline(
    api.reporting.getCurrentRebuild(formId),
    deadline - Date.now(),
  );
  if (read === TIMED_OUT) return stillRunning;
  const current = toResult(read, {
    fallbackMessage: "Failed to read the reporting rebuild.",
  });
  const settled = settle(current, follow);
  if (settled) return settled;
  const remaining = deadline - Date.now();
  if (remaining <= 0) return stillRunning;
  await pause(Math.min(POLL_INTERVAL_MS, remaining));
  return poll(api, formId, deadline, follow);
}

/**
 * Polls `rebuilds/current` until the rebuild this request started or joined finishes, one way or the other.
 * `current` is the form's latest rebuild, so a different id means a newer rebuild has taken over: it is never
 * adopted as ours. Without a known id, the first one read is the one followed.
 */
export function followRebuild(
  api: EndatixApi,
  formId: string,
  startedId?: string,
): Promise<Result<ReportingRebuildView>> {
  return poll(api, formId, Date.now() + MAX_WAIT_MS, {
    followed: startedId,
    failedReads: 0,
  });
}

const STOPPED_MESSAGE =
  "The reporting rebuild stopped before it finished. Rebuild again to continue.";

const missingRows = (failed: number) => {
  if (failed === 0)
    return "The reporting rebuild did not finish preparing every submission. Rebuild again to retry.";
  const [noun, verb] =
    failed === 1 ? ["submission", "is"] : ["submissions", "are"];
  return `${failed} ${noun} could not be prepared and ${verb} missing from the export. Rebuild again to retry.`;
};

/** The reader's reason a finished rebuild left the export incomplete; null when it completed. */
export function rebuildFailure(rebuild: ReportingRebuildView) {
  if (rebuild.status !== "failed") return null;
  const { failed } = rebuild.progress;
  const stopped = rebuild.failureReason === "stopped";
  return {
    kind: Kind.Error,
    errorType: ErrorType.Error,
    message: stopped ? STOPPED_MESSAGE : missingRows(failed),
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
