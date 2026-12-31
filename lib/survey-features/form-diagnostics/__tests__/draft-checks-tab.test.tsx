import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { bindDefinitionSource } from "../../survey-design/definition-source";
import { SurveyCreatorModel } from "survey-creator-core";
import type { FormCheckReport } from "@/lib/endatix-api/forms/draft-types";
import { Result } from "@/lib/result";
import { DesignSurveyProvider, useSurveyDesigner } from "../../designer/design-survey.context";
import { FormDiagnosticsPlugin } from "../form-diagnostics-plugin";
import { DraftChecks, type DraftChecksPort } from "../ui/draft-checks.context";
import { FormDiagnosticsView } from "../ui/form-diagnostics-tab";

const report: FormCheckReport = {
  draftVersion: "3",
  contentHash: "a".repeat(64),
  outcome: "warn",
  findings: [{
    key: "reporting/compile-limit:Columns", code: "reporting/compile-limit", severity: "warning",
    blocking: false, requiresAck: true, message: "Too many report columns.", path: {}, origin: "server",
  }, {
    key: "export/not-checked:", code: "export/not-checked", severity: "info",
    blocking: false, requiresAck: false, message: "Export names have not been checked.", path: {}, origin: "server",
  }],
};

function plugin() {
  const creator = new SurveyCreatorModel();
  creator.JSON = { elements: [{ type: "text", name: "q1" }] };
  return new FormDiagnosticsPlugin(creator);
}

function status(label: string) {
  const row = screen.getByText(label, { selector: "dt" }).parentElement!;
  return within(row).getByText(/./, { selector: "dd" }).textContent;
}

let designer: ReturnType<typeof useSurveyDesigner> | undefined;
function Designer() {
  designer = useSurveyDesigner();
  return null;
}

function renderTab(check?: DraftChecksPort) {
  const model = plugin();
  const tab = <DesignSurveyProvider><Designer /><FormDiagnosticsView model={model} /></DesignSurveyProvider>;
  render(check ? <DraftChecks value={check}>{tab}</DraftChecks> : tab);
  fireEvent.click(screen.getByText("All checks and settings"));
}

it("shows the server's draft checks under All checks and settings", async () => {
  // Arrange
  const check = vi.fn<DraftChecksPort>().mockResolvedValue(Result.success(report));

  // Act
  renderTab(check);

  // Assert
  await waitFor(() => expect(status("Reporting limits")).toContain("Needs review"));
  expect(status("Reporting limits")).toContain("Too many report columns.");
  expect(status("Question types")).toContain("OK");
  expect(check).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("heading", { name: "1 thing worth reviewing" })).toBeTruthy();
});

it("shows the checks as pending while they run and unavailable when the call fails", async () => {
  // Arrange
  let fail!: (reason: unknown) => void;
  const check = vi.fn<DraftChecksPort>(() => new Promise((_, reject) => { fail = reject; }));
  renderTab(check);
  expect(status("Publish checks")).toContain("Pending");

  // Act
  await act(async () => fail(new Error("offline")));

  // Assert
  expect(status("Publish checks")).toContain("Unavailable");
});

it("checks again after a save and says the rows reflect the last save meanwhile", async () => {
  // Arrange
  const check = vi.fn<DraftChecksPort>().mockResolvedValue(Result.success(report));
  renderTab(check);
  await waitFor(() => expect(check).toHaveBeenCalledTimes(1));

  // Act
  act(() => designer!.setHasUnsavedChanges(true));

  // Assert
  expect(screen.getByText("Publish checks reflect the last save.")).toBeTruthy();
  expect(check).toHaveBeenCalledTimes(1);
  act(() => designer!.setHasUnsavedChanges(false));
  await waitFor(() => expect(check).toHaveBeenCalledTimes(2));
  expect(screen.queryByText("Publish checks reflect the last save.")).toBeNull();
});

it("shows no publish checks where no form draft is being edited", () => {
  // Act
  renderTab();

  // Assert
  expect(screen.queryByText("Reporting limits")).toBeNull();
  expect(screen.queryByText("Publish checks")).toBeNull();
});

it("keeps the first check's report when an edit starts while it runs", async () => {
  // Arrange
  let finish!: (value: Result<FormCheckReport>) => void;
  const check = vi.fn<DraftChecksPort>(() => new Promise(resolve => { finish = resolve; }));
  renderTab(check);

  // Act
  act(() => designer!.setHasUnsavedChanges(true));
  await act(async () => finish(Result.success(report)));

  // Assert
  expect(status("Reporting limits")).toContain("Needs review");
  expect(screen.getByText("Publish checks reflect the last save.")).toBeTruthy();
});

it("says the rows reflect the last save until the check after a save returns", async () => {
  // Arrange
  let finish!: (value: Result<FormCheckReport>) => void;
  const check = vi.fn<DraftChecksPort>().mockResolvedValueOnce(Result.success(report))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  renderTab(check);
  await waitFor(() => expect(status("Reporting limits")).toContain("Needs review"));
  act(() => designer!.setHasUnsavedChanges(true));

  // Act
  act(() => designer!.setHasUnsavedChanges(false));

  // Assert
  expect(screen.getByText("Publish checks reflect the last save.")).toBeTruthy();
  await act(async () => finish(Result.success({ ...report, outcome: "pass", findings: report.findings.slice(1) })));
  expect(screen.queryByText("Publish checks reflect the last save.")).toBeNull();
  expect(status("Reporting limits")).toContain("OK");
});

it("shows why the checks could not run", async () => {
  // Arrange
  const check = vi.fn<DraftChecksPort>().mockResolvedValue(Result.error("Could not check the draft."));

  // Act
  renderTab(check);

  // Assert
  await waitFor(() => expect(status("Publish checks")).toContain("Could not check the draft."));
  expect(status("Publish checks")).toContain("Unavailable");
});

function boundPlugin() {
  const creator = new SurveyCreatorModel();
  const json = { elements: [{ type: "text", name: "q1" }] };
  creator.JSON = json;
  bindDefinitionSource(creator, json);
  return new FormDiagnosticsPlugin(creator);
}

it("counts a server finding in the headline and leaves the open section open when it arrives", async () => {
  // Arrange: a bound definition, so the Hub's own checks pass and the section opens before the report
  let finish!: (value: Result<FormCheckReport>) => void;
  const check = vi.fn<DraftChecksPort>(() => new Promise(resolve => { finish = resolve; }));
  render(<DesignSurveyProvider><DraftChecks value={check}><FormDiagnosticsView model={boundPlugin()} /></DraftChecks></DesignSurveyProvider>);
  const toggle = screen.getByRole("button", { name: /All checks and settings/ });
  expect(toggle.getAttribute("aria-expanded")).toBe("true");

  // Act
  await act(async () => finish(Result.success(report)));

  // Assert
  expect(screen.getByRole("heading", { name: "1 thing worth reviewing" })).toBeTruthy();
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(status("Reporting limits")).toContain("Needs review");
});

it("shows the stale note while the section is collapsed", async () => {
  // Arrange: an unbound definition, so the Hub's image check is unavailable and the section starts collapsed
  const check = vi.fn<DraftChecksPort>().mockResolvedValue(Result.success(report));
  render(<DesignSurveyProvider><Designer /><DraftChecks value={check}><FormDiagnosticsView model={plugin()} /></DraftChecks></DesignSurveyProvider>);
  await waitFor(() => expect(check).toHaveBeenCalled());

  // Act
  act(() => designer!.setHasUnsavedChanges(true));

  // Assert
  expect(screen.getByRole("button", { name: /All checks and settings/ }).getAttribute("aria-expanded")).toBe("false");
  expect(screen.getByText("Publish checks reflect the last save.")).toBeTruthy();
});

it("says how many checks could not run instead of 'No action needed'", async () => {
  // Arrange
  const check = vi.fn<DraftChecksPort>().mockResolvedValue(Result.error("Could not check the draft."));

  // Act
  renderTab(check);

  // Assert
  expect(await screen.findByRole("heading", { name: "1 check could not run" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "No action needed" })).toBeNull();
});

it("keeps the things worth reviewing as the headline and names the checks that could not run", async () => {
  // Arrange
  const check = vi.fn<DraftChecksPort>().mockResolvedValue(Result.success({
    ...report,
    outcome: "block",
    findings: [{ ...report.findings[0], code: "definition/unreadable", blocking: true }],
  }));

  // Act
  renderTab(check);

  // Assert
  expect(await screen.findByRole("heading", { name: "1 thing worth reviewing" })).toBeTruthy();
  expect(screen.getByText("3 checks could not run")).toBeTruthy();
});
