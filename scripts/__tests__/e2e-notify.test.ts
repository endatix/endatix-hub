import { describe, expect, it, vi } from "vitest";
import { notify } from "../e2e-notify.mjs";

const CONTEXT = {
  repo: { owner: "endatix", repo: "endatix-hub" },
  serverUrl: "https://github.com",
  runId: 42,
  eventName: "schedule",
  ref: "refs/heads/main",
  sha: "0123456789abcdef",
};

function fakeGitHub(openIssues: unknown[]) {
  const rest = {
    issues: {
      listForRepo: vi.fn(),
      create: vi.fn().mockResolvedValue({
        data: { html_url: "https://github.com/endatix/endatix-hub/issues/9" },
      }),
      createComment: vi.fn().mockResolvedValue({}),
      update: vi.fn().mockResolvedValue({}),
    },
  };
  return {
    rest,
    paginate: vi.fn().mockResolvedValue(openIssues),
  };
}

function fakeCore() {
  const outputs: Record<string, string> = {};
  return {
    outputs,
    info: vi.fn(),
    setOutput: (name: string, value: string) => {
      outputs[name] = value;
    },
  };
}

const OPEN = {
  number: 7,
  title: "Nightly e2e run is failing",
  html_url: "https://github.com/endatix/endatix-hub/issues/7",
  user: { login: "github-actions[bot]" },
};

describe("notify", () => {
  it("opens the nightly issue on a failure on main", async () => {
    const github = fakeGitHub([]);
    const core = fakeCore();
    await notify({ github, context: CONTEXT, core, outcome: "failure" });

    expect(github.rest.issues.create).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Nightly e2e run is failing" }),
    );
    expect(core.outputs.transition).toBe("failure");
    expect(core.outputs.slack_text).toContain("issues/9");
  });

  it("comments and closes the open issue on recovery", async () => {
    const github = fakeGitHub([OPEN]);
    const core = fakeCore();
    await notify({ github, context: CONTEXT, core, outcome: "success" });

    expect(github.rest.issues.createComment).toHaveBeenCalledWith(
      expect.objectContaining({ issue_number: 7 }),
    );
    expect(github.rest.issues.update).toHaveBeenCalledWith(
      expect.objectContaining({ issue_number: 7, state: "closed" }),
    );
    expect(core.outputs.transition).toBe("recovery");
  });

  it("leaves main's issue alone on a branch run", async () => {
    const github = fakeGitHub([OPEN]);
    const core = fakeCore();
    await notify({
      github,
      context: {
        ...CONTEXT,
        eventName: "workflow_dispatch",
        ref: "refs/heads/ci/x",
      },
      core,
      outcome: "success",
    });

    expect(github.rest.issues.update).not.toHaveBeenCalled();
    expect(core.outputs.transition).toBe("none");
    expect(core.outputs.slack_text).toBe("");
  });
});
