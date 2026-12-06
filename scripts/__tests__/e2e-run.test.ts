import { describe, expect, it } from "vitest";
import {
  decideIssueAction,
  failureIssueBody,
  failureIssueTitle,
  findFailureIssue,
  recoveryComment,
  renderSummary,
  repeatComment,
  slackText,
  summarizeReport,
} from "../lib/e2e-run.mjs";

const RUN = {
  runUrl: "https://github.com/endatix/endatix-hub/actions/runs/1",
  event: "schedule",
  ref: "main",
  sha: "0123456789abcdef",
  apiSha: "fedcba9876543210",
};

const BOT_ISSUE = {
  number: 7,
  title: "Nightly e2e run is failing",
  user: { login: "github-actions[bot]" },
};

describe("decideIssueAction", () => {
  it.each([
    ["failure", undefined, "open", "failure"],
    ["failure", BOT_ISSUE, "comment", "repeat"],
    ["success", BOT_ISSUE, "close", "recovery"],
    ["success", undefined, "none", "none"],
    ["cancelled", BOT_ISSUE, "none", "none"],
    ["skipped", undefined, "none", "none"],
  ])("%s with issue %o → %s", (outcome, issue, action, transition) => {
    expect(decideIssueAction(outcome, issue)).toEqual({ action, transition });
  });
});

describe("findFailureIssue", () => {
  it("finds only the workflow's own issue with the exact title", () => {
    const issues = [
      {
        number: 1,
        title: "Nightly e2e run is failing",
        user: { login: "someone" },
      },
      {
        number: 2,
        title: "Nightly e2e run is failing again",
        user: { login: "github-actions[bot]" },
      },
      { ...BOT_ISSUE, number: 3, pull_request: {} },
      BOT_ISSUE,
    ];
    expect(findFailureIssue(issues, "main")?.number).toBe(7);
  });

  it("returns undefined when none matches", () => {
    expect(findFailureIssue([], "main")).toBeUndefined();
  });

  it("keeps a branch's issue apart from main's", () => {
    const branchIssue = {
      ...BOT_ISSUE,
      number: 9,
      title: failureIssueTitle("ci/x"),
    };
    expect(failureIssueTitle("ci/x")).toBe("E2E runs on ci/x are failing");
    expect(findFailureIssue([BOT_ISSUE, branchIssue], "ci/x")?.number).toBe(9);
    expect(findFailureIssue([branchIssue], "main")).toBeUndefined();
  });
});

describe("messages", () => {
  it("names the run, the Hub and the API commits", () => {
    expect(failureIssueBody(RUN)).toContain(
      "[Run](https://github.com/endatix/endatix-hub/actions/runs/1) (schedule on `main`, Hub `0123456`, API `fedcba9`)",
    );
    expect(repeatComment(RUN)).toMatch(/^Still failing: \[Run\]/);
    expect(recoveryComment(RUN)).toMatch(/Closing\.$/);
  });

  it("omits the API commit when it is unknown", () => {
    expect(repeatComment({ ...RUN, apiSha: undefined })).not.toContain("API");
  });

  it("posts to Slack on failure, repeat and recovery only", () => {
    const issue = "https://github.com/endatix/endatix-hub/issues/7";
    expect(slackText("failure", RUN, issue)).toContain(`Tracking: ${issue}`);
    expect(slackText("repeat", RUN, issue)).toContain("still failing");
    expect(slackText("recovery", RUN, issue)).toContain("green again");
    expect(slackText("none", RUN, issue)).toBe("");
  });
});

const REPORT = {
  stats: {
    expected: 10,
    unexpected: 1,
    flaky: 2,
    skipped: 3,
    duration: 90_000,
  },
  suites: [
    {
      title: "forms/json-tab-save.spec.ts",
      specs: [],
      suites: [
        {
          title: "JSON tab",
          specs: [
            {
              title: "saves",
              file: "forms/json-tab-save.spec.ts",
              tests: [{ status: "unexpected" }],
            },
            {
              title: "loads",
              file: "forms/json-tab-save.spec.ts",
              tests: [{ status: "expected" }],
            },
          ],
        },
      ],
    },
  ],
};

describe("summarizeReport", () => {
  it("counts and lists the tests that failed after retries", () => {
    expect(summarizeReport(REPORT)).toEqual({
      passed: 10,
      failed: 1,
      flaky: 2,
      skipped: 3,
      minutes: 1.5,
      failedTests: [
        {
          title: "forms/json-tab-save.spec.ts › JSON tab › saves",
          file: "forms/json-tab-save.spec.ts",
        },
      ],
    });
  });

  it("returns undefined when there is no report", () => {
    expect(summarizeReport(undefined)).toBeUndefined();
    expect(summarizeReport({})).toBeUndefined();
  });
});

describe("renderSummary", () => {
  it("renders the counts table and the failed tests", () => {
    const text = renderSummary(summarizeReport(REPORT), {
      ...RUN,
      outcome: "failure",
    });
    expect(text).toContain("## E2E: failure");
    expect(text).toContain("| 10 | 1 | 2 | 3 | 1.5 |");
    expect(text).toContain(
      "- forms/json-tab-save.spec.ts › JSON tab › saves (`forms/json-tab-save.spec.ts`)",
    );
  });

  it("omits the failed list on a green run", () => {
    const green = {
      ...REPORT,
      stats: { ...REPORT.stats, unexpected: 0 },
      suites: [],
    };
    expect(
      renderSummary(summarizeReport(green), { ...RUN, outcome: "success" }),
    ).not.toContain("### Failed");
  });

  it("says the tests never ran when there is no report", () => {
    expect(renderSummary(undefined, { ...RUN, outcome: "failure" })).toContain(
      "The tests did not run",
    );
  });
});
