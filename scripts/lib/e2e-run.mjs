// The nightly e2e run's bookkeeping (.github/workflows/e2e.yml): the job summary it writes and
// the failure issue it opens, updates and closes. Pure functions; the callers do the I/O.

/** The branch the nightly runs on. Its failure issue is the one the team watches. */
export const NIGHTLY_REF = "main";

/**
 * The one issue a failing ref keeps open, matched by exact title, so no label is needed. A manual
 * run on another branch gets an issue of its own and never opens, comments on or closes main's.
 * @param {string} ref the branch name, without refs/heads/
 */
export function failureIssueTitle(ref) {
  return ref === NIGHTLY_REF
    ? "Nightly e2e run is failing"
    : `E2E runs on ${ref} are failing`;
}

/**
 * What a finished run does to the failure issue.
 * - failure with no open issue: open one (transition "failure")
 * - failure with an open issue: comment on it (transition "repeat")
 * - success with an open issue: comment and close it (transition "recovery")
 * - anything else (a green run with nothing open, a cancelled or skipped job): nothing
 * @param {string} outcome the e2e job's result: success, failure, cancelled or skipped
 * @param {{ number: number } | undefined} openIssue
 * @returns {{ action: "open" | "comment" | "close" | "none", transition: "failure" | "repeat" | "recovery" | "none" }}
 */
export function decideIssueAction(outcome, openIssue) {
  if (outcome === "failure") {
    return openIssue
      ? { action: "comment", transition: "repeat" }
      : { action: "open", transition: "failure" };
  }
  if (outcome === "success" && openIssue) {
    return { action: "close", transition: "recovery" };
  }
  return { action: "none", transition: "none" };
}

/**
 * The ref's open failure issue, if any. Only an issue the workflow itself opened counts, so a
 * person's issue with the same title is never closed by a green run.
 * @param {Array<{ number: number, title: string, user?: { login?: string }, pull_request?: unknown }>} issues
 * @param {string} ref the branch name, without refs/heads/
 */
export function findFailureIssue(issues, ref) {
  const title = failureIssueTitle(ref);
  return issues.find(
    (issue) =>
      !issue.pull_request &&
      issue.title === title &&
      issue.user?.login === "github-actions[bot]",
  );
}

/**
 * The run's facts every message carries.
 * @typedef {{ runUrl: string, event: string, ref: string, sha: string, apiSha?: string }} RunFacts
 */

/** @param {RunFacts} run */
function runLine(run) {
  const api = run.apiSha ? `, API \`${run.apiSha.slice(0, 7)}\`` : "";
  return `[Run](${run.runUrl}) (${run.event} on \`${run.ref}\`, Hub \`${run.sha.slice(0, 7)}\`${api})`;
}

/** @param {RunFacts} run */
export function failureIssueBody(run) {
  return [
    "The e2e workflow's Playwright run against a disposable API and Hub failed.",
    "",
    `- First failure: ${runLine(run)}`,
    "- The run's `playwright-report-*` artifact holds the HTML report, traces and the API and Hub logs.",
    "- Each later failure adds a comment here. The next green run closes this issue.",
    "",
    "How to run the suite locally: `e2e/README.md`.",
  ].join("\n");
}

/** @param {RunFacts} run */
export function repeatComment(run) {
  return `Still failing: ${runLine(run)}`;
}

/** @param {RunFacts} run */
export function recoveryComment(run) {
  return `Green again: ${runLine(run)}. Closing.`;
}

/**
 * The Slack text for a transition, or "" when nothing should be posted.
 * @param {"failure" | "repeat" | "recovery" | "none"} transition
 * @param {RunFacts} run
 * @param {string} issueUrl
 */
export function slackText(transition, run, issueUrl) {
  const where = `${run.event} on ${run.ref}`;
  switch (transition) {
    case "failure":
      return `:red_circle: Hub e2e failed (${where}): ${run.runUrl}\nTracking: ${issueUrl}`;
    case "repeat":
      return `:red_circle: Hub e2e still failing (${where}): ${run.runUrl}\nTracking: ${issueUrl}`;
    case "recovery":
      return `:large_green_circle: Hub e2e green again (${where}): ${run.runUrl}`;
    default:
      return "";
  }
}

/**
 * Flattens a Playwright JSON report into the tests that failed (after retries) and the counts.
 * @param {{ stats?: Record<string, number>, suites?: unknown[] } | undefined} report
 */
export function summarizeReport(report) {
  if (!report?.stats) return undefined;
  const failed = [];
  const walk = (suite, titles) => {
    const path = suite.title ? [...titles, suite.title] : titles;
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        if (test.status === "unexpected") {
          failed.push({
            title: [...path, spec.title].join(" › "),
            file: spec.file,
          });
        }
      }
    }
    for (const child of suite.suites ?? []) walk(child, path);
  };
  for (const suite of report.suites ?? []) walk(suite, []);
  const {
    expected = 0,
    unexpected = 0,
    flaky = 0,
    skipped = 0,
    duration = 0,
  } = report.stats;
  return {
    passed: expected,
    failed: unexpected,
    flaky,
    skipped,
    minutes: duration / 60000,
    failedTests: failed,
  };
}

/**
 * The Markdown job summary.
 * @param {ReturnType<typeof summarizeReport>} summary undefined when the tests never ran
 * @param {RunFacts & { outcome: string }} run
 */
export function renderSummary(summary, run) {
  const head = [`## E2E: ${run.outcome}`, "", runLine(run), ""];
  if (!summary) {
    return [
      ...head,
      "The tests did not run: a setup step failed. Its log says why.",
      "",
    ].join("\n");
  }
  const lines = [
    ...head,
    "| Passed | Failed | Flaky | Skipped | Minutes |",
    "| --- | --- | --- | --- | --- |",
    `| ${summary.passed} | ${summary.failed} | ${summary.flaky} | ${summary.skipped} | ${summary.minutes.toFixed(1)} |`,
    "",
  ];
  if (summary.failedTests.length > 0) {
    lines.push("### Failed", "");
    for (const test of summary.failedTests)
      lines.push(`- ${test.title} (\`${test.file}\`)`);
    lines.push(
      "",
      "The `playwright-report-*` artifact holds the HTML report and traces.",
      "",
    );
  }
  return lines.join("\n");
}
