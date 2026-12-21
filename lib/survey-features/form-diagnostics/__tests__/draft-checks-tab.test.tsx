import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { SurveyCreatorModel } from "survey-creator-core";
import type { FormCheckReport } from "@/lib/endatix-api/forms/draft-types";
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
  const check = vi.fn<DraftChecksPort>().mockResolvedValue(report);

  // Act
  renderTab(check);

  // Assert
  await waitFor(() => expect(status("Reporting question limit")).toContain("Needs review"));
  expect(status("Reporting question limit")).toContain("Too many report columns.");
  expect(status("Export names")).toContain("Checked when you publish");
  expect(check).toHaveBeenCalledTimes(1);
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
  const check = vi.fn<DraftChecksPort>().mockResolvedValue(report);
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
  expect(screen.queryByText("Export names")).toBeNull();
  expect(screen.queryByText("Publish checks")).toBeNull();
});
