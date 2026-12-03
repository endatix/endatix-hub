import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Result } from "@/lib/result";
import { ExportDialogStatusPanel } from "../ui/export-dialog-status-panel";
import type { PrepareFailure } from "../use-prepare-attempt.hook";

function renderFailure(failure: Partial<PrepareFailure>) {
  const prepareFailure: PrepareFailure = {
    ...Result.error("Completed submissions: 3 processed, 0 skipped, 1 failed."),
    step: "backfill",
    ...failure,
  } as PrepareFailure;
  render(
    <ExportDialogStatusPanel
      phase="error"
      prepareFailure={prepareFailure}
      inlineError={prepareFailure.message}
      prepareOutcome={null}
    />,
  );
}

describe("ExportDialogStatusPanel failed rows", () => {
  it("names a rebuild that finished with failed rows and lists them", () => {
    // Act
    renderFailure({ partial: true, failed: 1, failedSubmissionIds: ["11"] });

    // Assert
    expect(
      screen.getByText("Rebuild finished with failed submissions"),
    ).toBeDefined();
    fireEvent.click(
      screen.getByRole("button", { name: "Failed submissions (1)" }),
    );
    expect(screen.getByText("11")).toBeDefined();
  });

  it("keeps the interrupted title, and says how many failed rows are not listed", () => {
    // Act
    renderFailure({ failed: 52, failedSubmissionIds: ["11", "12"] });

    // Assert
    expect(
      screen.getByText("Rebuild failed during submission processing"),
    ).toBeDefined();
    fireEvent.click(
      screen.getByRole("button", { name: "Failed submissions (52)" }),
    );
    expect(screen.getByText("and 50 more.")).toBeDefined();
  });
});
