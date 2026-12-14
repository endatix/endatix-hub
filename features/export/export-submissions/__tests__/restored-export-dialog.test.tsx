import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ErrorType, Kind, Result } from "@/lib/result";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import { prepareReportingExportAction } from "../../prepare-reporting-export";
import { REBUILD_RUNNING_MESSAGE } from "../../export-error-message";
import { ExportSubmissionsDialog } from "../ui/export-dialog";
import { listFormReportingLocalesAction } from "../list-form-reporting-locales.action";
import { exportGroups } from "./export-dialog-fixture";

vi.mock("../../prepare-reporting-export", () => ({
  prepareReportingExportAction: vi.fn(),
}));
vi.mock("../list-form-reporting-locales.action", () => ({
  listFormReportingLocalesAction: vi.fn(),
}));
vi.mock("../refresh-incomplete-submissions.action", () => ({
  refreshIncompleteSubmissionsAction: vi.fn(),
}));
vi.mock("@/features/analytics/posthog/client", () => ({
  useTrackEvent: () => ({}),
}));
vi.mock("@/lib/utils/hooks/use-media-query.hook", () => ({
  useMediaQuery: () => true,
}));

const partial = {
  kind: Kind.Error,
  errorType: ErrorType.Error,
  step: "backfill",
  message: "Two submissions failed.",
  traceId: "ref-1",
} as const;
const incomplete =
  "The last reporting rebuild of this form did not finish. 2 submissions are missing. Rebuild again before exporting.";
function mountDialog(groups = exportGroups) {
  return render(
    <ExportSubmissionsDialog
      open
      onOpenChange={vi.fn()}
      formId="42"
      canRebuild
      groups={groups}
      statusGroups={[]}
      listFilters={{ locale: "fr" }}
      isExporting={false}
      onExport={vi.fn()}
    />,
  );
}
function expectExportBlocked() {
  expect(
    screen.queryByRole("button", {
      name: /^Export$|Back to export|Download with previous schema/,
    }),
  ).toBeNull();
}
beforeEach(() => {
  stubResizeObserver();
});

it("blocks export when the server says the last rebuild did not finish, from any tab", async () => {
  // Arrange: a fresh mount has no tab-local marker; only the server's readiness says so.
  vi.mocked(listFormReportingLocalesAction).mockResolvedValueOnce(
    Result.error(incomplete),
  );

  // Act
  mountDialog();

  // Assert
  await screen.findByText(incomplete);
  expect(
    screen.getByRole("button", { name: "Prepare and retry" }),
  ).toBeDefined();
  expectExportBlocked();
});

it("reopens export once a rebuild has completed", async () => {
  // Arrange
  vi.mocked(listFormReportingLocalesAction)
    .mockResolvedValueOnce(Result.error(incomplete))
    .mockResolvedValueOnce(Result.success(["default"]));
  vi.mocked(prepareReportingExportAction).mockResolvedValueOnce(
    Result.success({ processed: 2, skipped: 0, failed: 0 }),
  );
  mountDialog();

  // Act
  fireEvent.click(
    await screen.findByRole("button", { name: "Prepare and retry" }),
  );

  // Assert
  expect(await screen.findByText(/You can export now/)).toBeDefined();
});

it("shows a failed rebuild's rows and reference, and keeps export blocked", async () => {
  // Arrange
  vi.mocked(listFormReportingLocalesAction).mockResolvedValueOnce(
    Result.success(["default"]),
  );
  vi.mocked(prepareReportingExportAction).mockResolvedValueOnce(partial);
  mountDialog();

  // Act
  fireEvent.click(
    await screen.findByRole("button", { name: /rebuild reporting data/i }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Prepare for export" }));

  // Assert
  await screen.findByText(partial.message);
  expect(screen.getByText("ref-1")).toBeDefined();
  expectExportBlocked();
});

it("offers to follow a rebuild another tab is running, then reaches Ready", async () => {
  // Arrange
  vi.mocked(listFormReportingLocalesAction)
    .mockResolvedValueOnce(Result.error(REBUILD_RUNNING_MESSAGE))
    .mockResolvedValueOnce(Result.success(["default"]));
  vi.mocked(prepareReportingExportAction).mockResolvedValueOnce(
    Result.success({ processed: 5, skipped: 0, failed: 0 }),
  );
  mountDialog();

  // Act
  await screen.findByText(REBUILD_RUNNING_MESSAGE);
  expect(screen.queryByText("Export failed")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Prepare for export" }));

  // Assert
  expect(await screen.findByText(/You can export now/)).toBeDefined();
});
