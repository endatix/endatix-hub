import "server-only";

import type { EndatixApi } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import {
  backfillReportingSubmissions,
  formatBackfillCounts,
  type BackfillRunSummary,
} from "../backfill-reporting-submissions.server";

const SCOPES = [
  { scope: "completed", label: "Completed submissions" },
  { scope: "incomplete", label: "Incomplete submissions" },
] as const;

/** The summed run and one line per scope, so a partial run says which scope stopped. */
export type EveryScopeRun = { summary: BackfillRunSummary; report: string };

const asSentence = (text: string) => (text.endsWith(".") ? text : `${text}.`);

function report(lines: string[], stoppedAt: number) {
  const notStarted = SCOPES.slice(stoppedAt + 1).map(
    ({ label }) => `${label}: not started.`,
  );
  return [...lines, ...notStarted].join(" ");
}

function add(total: BackfillRunSummary, run: BackfillRunSummary) {
  total.batches += run.batches;
  total.processed += run.processed;
  total.skipped += run.skipped;
  total.failed += run.failed;
  total.failedSubmissionIds.push(...run.failedSubmissionIds);
  total.finished = run.finished;
}

/**
 * Force-reprocesses completed, then incomplete, submissions, each paged to
 * the end. A scope that errors or does not finish stops the run: the next
 * scope never starts, and the report says so.
 */
export async function rebuildEveryScope(
  api: EndatixApi,
  formId: string,
): Promise<Result<EveryScopeRun>> {
  const summary: BackfillRunSummary = {
    batches: 0,
    processed: 0,
    skipped: 0,
    failed: 0,
    failedSubmissionIds: [],
    finished: false,
  };
  const lines: string[] = [];

  for (const [index, { scope, label }] of SCOPES.entries()) {
    const run = await backfillReportingSubmissions(api, formId, {
      force: true,
      completionScope: scope,
    });
    if (Result.isError(run)) {
      const line = `${label}: ${asSentence(run.message)}`;
      return { ...run, message: report([...lines, line], index) };
    }

    add(summary, run.value);
    lines.push(`${label}: ${formatBackfillCounts(run.value)}`);
    if (!run.value.finished) {
      return Result.success({ summary, report: report(lines, index) });
    }
  }

  return Result.success({ summary, report: lines.join(" ") });
}
