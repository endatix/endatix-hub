#!/usr/bin/env node
// Job summary step of the e2e workflow (.github/workflows/e2e.yml). Prints Markdown to stdout.
//
// Usage: node scripts/e2e-summary.mjs >> "$GITHUB_STEP_SUMMARY"
// Env:   PLAYWRIGHT_JSON_OUTPUT_FILE  the JSON report the test step wrote (missing = tests never ran)
//        OUTCOME                      the job's status so far
//        API_SHA                      the endatix/endatix commit the API was built from
//        GITHUB_*                     set by GitHub Actions
import { existsSync, readFileSync } from "node:fs";
import { renderSummary, summarizeReport } from "./lib/e2e-run.mjs";

const env = process.env;
const reportPath = env.PLAYWRIGHT_JSON_OUTPUT_FILE;
const report =
  reportPath && existsSync(reportPath)
    ? JSON.parse(readFileSync(reportPath, "utf8"))
    : undefined;

process.stdout.write(
  renderSummary(summarizeReport(report), {
    outcome: env.OUTCOME ?? "unknown",
    runUrl: `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`,
    event: env.GITHUB_EVENT_NAME ?? "",
    ref: env.GITHUB_REF_NAME ?? "",
    sha: env.GITHUB_SHA ?? "",
    apiSha: env.API_SHA,
  }),
);
