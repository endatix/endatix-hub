import "server-only";

import type { EndatixApi } from "@/lib/endatix-api";
import { Result, type Error as ResultError } from "@/lib/result";
import {
  addToSummary,
  backfillReportingSubmissions,
  emptyBackfillSummary,
  failedRowList,
  formatBackfillCounts,
  type BackfillRunSummary,
  type FailedRowList,
} from "../backfill-reporting-submissions.server";

const SCOPES = [
  { scope: "completed", label: "Completed submissions" },
  { scope: "incomplete", label: "Incomplete submissions" },
] as const;

/** The summed run and one line per scope, so a partial run says which scope stopped. */
export type EveryScopeRun = { summary: BackfillRunSummary; report: string };

const asSentence = (text: string) => (text.endsWith(".") ? text : `${text}.`);

/** The scope lines so far, then every scope after `stoppedAt` as not started. */
function report(lines: string[], stoppedAt: number) {
  const notStarted = SCOPES.slice(stoppedAt + 1).map(
    ({ label }) => `${label}: not started.`,
  );
  return [...lines, ...notStarted].join(" ");
}

/** An errored scope keeps the failed rows found before it, in this scope and the earlier ones. */
function stoppedByError(
  error: ResultError & FailedRowList,
  summary: BackfillRunSummary,
  message: string,
) {
  const failedSubmissionIds = error.failedSubmissionIds ?? [];
  const failed = error.failed ?? 0;
  addToSummary(summary, {
    ...emptyBackfillSummary(),
    failed,
    failedSubmissionIds,
  });
  return { ...error, message, ...failedRowList(summary) };
}

const forceScope = (
  api: EndatixApi,
  formId: string,
  completionScope: (typeof SCOPES)[number]["scope"],
) =>
  backfillReportingSubmissions(api, formId, { force: true, completionScope });

/**
 * Force-reprocesses completed, then incomplete, submissions, each paged to
 * the end. A scope that errors or does not finish stops the run: the next
 * scope never starts, and the report says so.
 */
export async function rebuildEveryScope(
  api: EndatixApi,
  formId: string,
): Promise<Result<EveryScopeRun>> {
  const summary = emptyBackfillSummary();
  const lines: string[] = [];
  for (const [index, { scope, label }] of SCOPES.entries()) {
    const run = await forceScope(api, formId, scope);
    if (Result.isError(run)) {
      const line = `${label}: ${asSentence(run.message)}`;
      return stoppedByError(run, summary, report([...lines, line], index));
    }
    addToSummary(summary, run.value);
    lines.push(`${label}: ${formatBackfillCounts(run.value)}`);
    if (!run.value.finished)
      return Result.success({ summary, report: report(lines, index) });
  }
  summary.finished = true;
  return Result.success({ summary, report: lines.join(" ") });
}
