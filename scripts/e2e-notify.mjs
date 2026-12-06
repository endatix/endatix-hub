// Notify step of the e2e workflow (.github/workflows/e2e.yml), loaded by actions/github-script.
// Opens, comments on or closes the failure issue, and sets the outputs the Slack step reads:
// `transition` (failure, repeat, recovery or none) and `slack_text`. Each branch has its own
// issue (failureIssueTitle), so only runs on main touch the nightly one.
import {
  decideIssueAction,
  failureIssueBody,
  failureIssueTitle,
  findFailureIssue,
  recoveryComment,
  repeatComment,
  slackText,
} from "./lib/e2e-run.mjs";

/**
 * @param {{ github: any, context: any, core: any, outcome: string, apiSha?: string }} args
 */
export async function notify({ github, context, core, outcome, apiSha }) {
  const { owner, repo } = context.repo;
  const run = {
    runUrl: `${context.serverUrl}/${owner}/${repo}/actions/runs/${context.runId}`,
    event: context.eventName,
    ref: context.ref.replace(/^refs\/heads\//, ""),
    sha: context.sha,
    apiSha,
  };
  const open = await github.paginate(github.rest.issues.listForRepo, {
    owner,
    repo,
    state: "open",
    per_page: 100,
  });
  const issue = findFailureIssue(open, run.ref);
  const { action, transition } = decideIssueAction(outcome, issue);
  let issueUrl = issue?.html_url ?? "";

  if (action === "open") {
    const created = await github.rest.issues.create({
      owner,
      repo,
      title: failureIssueTitle(run.ref),
      body: failureIssueBody(run),
    });
    issueUrl = created.data.html_url;
  } else if (action === "comment") {
    await github.rest.issues.createComment({
      owner,
      repo,
      issue_number: issue.number,
      body: repeatComment(run),
    });
  } else if (action === "close") {
    await github.rest.issues.createComment({
      owner,
      repo,
      issue_number: issue.number,
      body: recoveryComment(run),
    });
    await github.rest.issues.update({
      owner,
      repo,
      issue_number: issue.number,
      state: "closed",
      state_reason: "completed",
    });
  }

  core.info(["e2e", `${outcome}:`, action, issueUrl].filter(Boolean).join(" "));
  core.setOutput("transition", transition);
  core.setOutput("slack_text", slackText(transition, run, issueUrl));
}
