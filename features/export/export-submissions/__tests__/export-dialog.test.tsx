import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import { COLLECTION_STATUS_FACET_GROUPS } from "@/features/submissions/ui/describe-collection-status";
import {
  ExportSubmissionsDialog,
  type ExportSubmissionsDialogProps,
} from "../ui/export-dialog";
import { exportGroups, preparedSchema, retainedConflict, stubAttachments, supportedLocales } from "./export-dialog-fixture";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import * as downloads from "@/lib/utils/files-download";

const mockOnExport = vi.fn();
const mockOnOpenChange = vi.fn();
const mockTrackFeatureUsage = vi.fn();
const mockListFormReportingLocalesAction = vi.fn();
const mockPrepareReportingExportAction = vi.fn();
const mockRefreshIncompleteSubmissionsAction = vi.fn();

type ExportTarget = "Submissions" | "Codebook";

type ExportPanelMockProps = {
  children: React.ReactNode;
  open: boolean;
  desktopType?: string;
  dismissible?: boolean;
  onOpenChange: (open: boolean) => void;
};

let latestPanelProps: ExportPanelMockProps | null = null;

vi.mock("../list-form-reporting-locales.action", () => ({
  listFormReportingLocalesAction: (...args: unknown[]) =>
    mockListFormReportingLocalesAction(...args),
}));

vi.mock("../refresh-incomplete-submissions.action", () => ({
  refreshIncompleteSubmissionsAction: (...args: unknown[]) =>
    mockRefreshIncompleteSubmissionsAction(...args),
}));

vi.mock("@/features/export/prepare-reporting-export", () => ({
  prepareReportingExportAction: (...args: unknown[]) =>
    mockPrepareReportingExportAction(...args),
}));

beforeEach(() => {
  stubResizeObserver();
});

vi.mock("@/features/analytics/posthog/client", () => ({
  useTrackEvent: () => ({
    trackFeatureUsage: mockTrackFeatureUsage,
  }),
}));

vi.mock("@/components/ui/responsive-panel", () => ({
  ResponsivePanel: (props: ExportPanelMockProps) => {
    latestPanelProps = props;
    return props.open ? (
      <div data-testid="export-panel" data-desktop-type={props.desktopType}>
        {props.children}
      </div>
    ) : null;
  },
  ResponsivePanelHeader: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  ResponsivePanelTitle: ({ children }: { children: React.ReactNode }) => (
    <h1>{children}</h1>
  ),
  ResponsivePanelDescription: ({ children }: { children: React.ReactNode }) => (
    <p>{children}</p>
  ),
  ResponsivePanelBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  ResponsivePanelFooter: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="export-panel-footer">{children}</div>
  ),
}));

vi.mock("@/components/ui/select", async () => {
  const React = await import("react");

  type SelectWalkProps = {
    id?: string;
    "aria-describedby"?: string;
    value?: unknown;
    textValue?: string;
    children?: React.ReactNode;
  };

  function textOf(node: React.ReactNode): string {
    if (typeof node === "string" || typeof node === "number") {
      return String(node);
    }

    if (Array.isArray(node)) {
      return node.map((child) => textOf(child)).join("");
    }

    if (
      React.isValidElement<SelectWalkProps>(node) &&
      node.props.children != null
    ) {
      return textOf(node.props.children);
    }

    return "";
  }

  function walkOptions(
    node: React.ReactNode,
  ): Array<{ value: string; label: string }> {
    const opts: Array<{ value: string; label: string }> = [];
    React.Children.forEach(node, (child) => {
      if (!React.isValidElement<SelectWalkProps>(child)) {
        return;
      }

      if (typeof child.props.value === "string") {
        const label = (
          child.props.textValue ?? textOf(child.props.children)
        ).trim();
        if (label) {
          opts.push({
            value: child.props.value,
            label,
          });
        }
      }
      if (child.props.children) {
        opts.push(...walkOptions(child.props.children));
      }
    });
    return opts;
  }

  function findTriggerProps(
    node: React.ReactNode,
  ): { id: string; describedBy?: string } | undefined {
    let found: { id: string; describedBy?: string } | undefined;
    React.Children.forEach(node, (child) => {
      if (found || !React.isValidElement<SelectWalkProps>(child)) {
        return;
      }

      if (typeof child.props.id === "string") {
        found = {
          id: child.props.id,
          describedBy: child.props["aria-describedby"],
        };
        return;
      }

      if (child.props.children) {
        found = findTriggerProps(child.props.children);
      }
    });
    return found;
  }

  return {
    Select: ({
      value,
      onValueChange,
      children,
      disabled,
    }: {
      value: string;
      onValueChange: (v: string) => void;
      children: React.ReactNode;
      disabled?: boolean;
    }) => {
      const items = walkOptions(children);
      const trigger = findTriggerProps(children);
      const triggerId = trigger?.id ?? "select";
      return (
        <select
          id={triggerId}
          aria-describedby={trigger?.describedBy}
          value={value}
          onChange={(e) => onValueChange(e.target.value)}
          disabled={disabled}
          data-testid={triggerId}
        >
          {items.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      );
    },
    SelectTrigger: ({
      children,
      id,
    }: {
      children: React.ReactNode;
      id?: string;
      className?: string;
    }) => <div id={id}>{children}</div>,
    SelectValue: ({ placeholder }: { placeholder?: string }) => (
      <span>{placeholder}</span>
    ),
    SelectContent: ({ children }: { children: React.ReactNode }) => (
      <>{children}</>
    ),
    SelectGroup: ({ children }: { children: React.ReactNode }) => (
      <>{children}</>
    ),
    SelectLabel: ({ children }: { children: React.ReactNode }) => (
      <>{children}</>
    ),
    SelectItem: () => null,
    SelectScrollUpButton: () => null,
    SelectScrollDownButton: () => null,
    SelectSeparator: () => null,
  };
});

vi.mock("@/components/ui/checkbox", () => ({
  Checkbox: ({
    checked,
    onCheckedChange,
    disabled,
    ...props
  }: {
    checked?: boolean;
    onCheckedChange?: (checked: boolean) => void;
    disabled?: boolean;
    id?: string;
  }) => (
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onCheckedChange?.(e.target.checked)}
      disabled={disabled}
      {...props}
    />
  ),
}));

vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    disabled,
    onClick,
    type,
    ref,
    asChild,
    ...props
  }: {
    children: React.ReactNode;
    disabled?: boolean;
    onClick?: () => void;
    type?: "button" | "submit";
    ref?: React.Ref<HTMLButtonElement>;
    asChild?: boolean;
  }) =>
    // The child is already the button, as with the real Slot.
    asChild ? (
      children
    ) : (
      <button type={type} disabled={disabled} onClick={onClick} {...props}>
        {children}
      </button>
    ),
}));

vi.mock("@/components/ui/label", () => ({
  Label: ({
    children,
    htmlFor,
    ...props
  }: {
    children: React.ReactNode;
    htmlFor?: string;
    className?: string;
  }) => (
    <label htmlFor={htmlFor} {...props}>
      {children}
    </label>
  ),
}));

vi.mock("@/components/ui/alert", () => ({
  Alert: ({ children }: { children: React.ReactNode }) => (
    <div role="alert">{children}</div>
  ),
  AlertTitle: ({ children }: { children: React.ReactNode }) => (
    <strong>{children}</strong>
  ),
  AlertDescription: ({ children }: { children: React.ReactNode }) => (
    <span>{children}</span>
  ),
}));

function createProps(
  overrides?: Partial<ExportSubmissionsDialogProps>,
): ExportSubmissionsDialogProps {
  return {
    open: true,
    onOpenChange: mockOnOpenChange,
    formId: "100",
    canRebuild: true,
    groups: exportGroups,
    statusGroups: COLLECTION_STATUS_FACET_GROUPS,
    listFilters: undefined,
    isExporting: false,
    onExport: mockOnExport,
    ...overrides,
  };
}

async function waitForReady() {
  await waitFor(() => {
    expect(screen.getByRole("button", { name: /^export$/i })).toBeDefined();
  });
}

/** Opens the panel, rebuilds, and lands on a retained-schema conflict. */
async function openRetainedConflict() {
  mockPrepareReportingExportAction.mockResolvedValue(retainedConflict);
  const view = render(<ExportSubmissionsDialog {...createProps()} />);
  await waitForReady();
  fireEvent.click(
    screen.getByRole("button", { name: /rebuild reporting data/i }),
  );
  fireEvent.click(screen.getByRole("button", { name: /prepare for export/i }));
  await screen.findByRole("button", { name: "Download with previous schema" });
  return view;
}

Element.prototype.scrollIntoView = vi.fn();

describe("ExportSubmissionsDialog", () => {
  beforeEach(() => {
    latestPanelProps = null;
    sessionStorage.clear();
    mockListFormReportingLocalesAction.mockResolvedValue(supportedLocales);
    mockPrepareReportingExportAction.mockResolvedValue(preparedSchema);
    mockOnExport.mockResolvedValue({ succeeded: true });
    mockRefreshIncompleteSubmissionsAction.mockResolvedValue(
      Result.success({ kind: "refreshed", failed: 0, finished: true }),
    );
  });

  it("renders the dialog title and description when open", async () => {
    render(<ExportSubmissionsDialog {...createProps()} />);
    expect(screen.getByText("Export submissions")).toBeDefined();
    await waitForReady();
    expect(screen.getByText(/Choose a file format/)).toBeDefined();
  });

  it("does not render when closed", () => {
    render(<ExportSubmissionsDialog {...createProps({ open: false })} />);
    expect(screen.queryByText("Export submissions")).toBeNull();
  });

  it("shows row filters by default for submission formats", async () => {
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();
    expect(screen.getByText("Include test submissions")).toBeDefined();
    expect(screen.getByRole("button", { name: /status/i })).toBeDefined();
    expect(screen.getByText("Created at")).toBeDefined();
    expect(screen.getByText("Started at")).toBeDefined();
    expect(screen.getByText("Completed at")).toBeDefined();
  });

  it("hides completed-at fields when only incomplete statuses are selected", async () => {
    render(
      <ExportSubmissionsDialog
        {...createProps({ listFilters: { collectionStatus: ["in_progress"] } })}
      />,
    );
    await waitForReady();

    expect(screen.queryByText("Completed at")).toBeNull();
  });

  it("shows Status as a labelled field that names an empty selection All statuses", async () => {
    render(<ExportSubmissionsDialog {...createProps({ listFilters: {} })} />);
    await waitForReady();

    const status = screen.getByLabelText("Status");
    expect(status.textContent).toContain("All statuses");
    expect(status.getAttribute("aria-describedby")).toBe(
      "export-submissions-status-hint",
    );
    expect(
      document.getElementById("export-submissions-status-hint")?.textContent,
    ).toMatch(/Incomplete submissions are updated first/i);
  });

  it("opens on the table's Status selection and says it came from the table", async () => {
    render(
      <ExportSubmissionsDialog
        {...createProps({ listFilters: { collectionStatus: ["in_progress"] } })}
      />,
    );
    await waitForReady();

    expect(screen.getByLabelText("Status").textContent).toContain(
      "In progress",
    );
    expect(
      screen.getByText("Prefilled from the filters on the submissions table."),
    ).toBeDefined();
    expect(
      screen.queryByRole("button", { name: "Use table filters" }),
    ).toBeNull();
  });

  it("says when the user changed the table's filters and offers the way back", async () => {
    render(
      <ExportSubmissionsDialog
        {...createProps({ listFilters: { collectionStatus: ["in_progress"] } })}
      />,
    );
    await waitForReady();

    fireEvent.click(screen.getByLabelText("Status"));
    fireEvent.click(await screen.findByRole("option", { name: /^complete/i }));

    expect(
      screen.getByText("Changed from the filters on the submissions table."),
    ).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Use table filters" }));

    expect(
      screen.getByText("Prefilled from the filters on the submissions table."),
    ).toBeDefined();
    expect(screen.getByLabelText("Status").textContent).not.toContain(
      "Complete",
    );
  });

  it("restores the table's dates and clears their range errors on Use table filters", async () => {
    render(
      <ExportSubmissionsDialog
        {...createProps({ listFilters: { createdFrom: "2026-01-01" } })}
      />,
    );
    await waitForReady();
    const [fromInput] = screen.getAllByLabelText("From");
    const [toInput] = screen.getAllByLabelText("To");
    fireEvent.change(fromInput, { target: { value: "2026-02-10" } });
    fireEvent.change(toInput, { target: { value: "2026-02-01" } });
    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));
    expect(
      screen.getByText("Created From must be on or before Created To."),
    ).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Use table filters" }));

    expect((fromInput as HTMLInputElement).value).toBe("2026-01-01");
    expect((toInput as HTMLInputElement).value).toBe("");
    expect(
      screen.queryByText("Created From must be on or before Created To."),
    ).toBeNull();
  });

  it("names the table filters an export cannot apply", async () => {
    render(
      <ExportSubmissionsDialog
        {...createProps({
          listFilters: { tableOnlyFilters: ["Review", "Submitter"] },
        })}
      />,
    );
    await waitForReady();

    expect(
      screen.getByText(
        "Prefilled from the filters on the submissions table. Its Review and Submitter filters don't apply to exports, so the file can include rows the table hides.",
      ),
    ).toBeDefined();
  });

  it("never sends the table-only filter names", async () => {
    render(
      <ExportSubmissionsDialog
        {...createProps({
          listFilters: {
            collectionStatus: ["complete"],
            tableOnlyFilters: ["Review"],
          },
        })}
      />,
    );
    await waitForReady();

    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    await waitFor(() => {
      expect(mockOnExport).toHaveBeenCalled();
    });
    expect(JSON.stringify(mockOnExport.mock.calls[0][0])).not.toContain(
      "tableOnlyFilters",
    );
  });

  it("shows inline error when created from > created to", async () => {
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    const fromInput = screen.getAllByLabelText("From")[0];
    const toInput = screen.getAllByLabelText("To")[0];

    fireEvent.change(fromInput, { target: { value: "2026-01-10" } });
    fireEvent.change(toInput, { target: { value: "2026-01-01" } });

    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    expect(
      screen.getByText("Created From must be on or before Created To."),
    ).toBeDefined();
    expect(mockOnExport).not.toHaveBeenCalled();
    expect(mockTrackFeatureUsage).not.toHaveBeenCalled();
  });

  it("shows inline error when completed from > completed to", async () => {
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    const completedFrom = screen.getAllByLabelText("From")[3];
    const completedTo = screen.getAllByLabelText("To")[3];

    fireEvent.change(completedFrom, { target: { value: "2026-01-10" } });
    fireEvent.change(completedTo, { target: { value: "2026-01-01" } });

    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    expect(
      screen.getByText("Completed From must be on or before Completed To."),
    ).toBeDefined();
    expect(mockOnExport).not.toHaveBeenCalled();
    expect(mockTrackFeatureUsage).not.toHaveBeenCalled();
  });

  it("passes filters to onExport on submit", async () => {
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    const fromInput = screen.getAllByLabelText("From")[0];
    fireEvent.change(fromInput, { target: { value: "2026-01-01" } });

    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    await waitFor(() => {
      expect(mockOnExport).toHaveBeenCalledWith({
        formatKey: "csv",
        exportName: "CSV",
        exportFormatId: "csv-1",
        fallbackExtension: "csv",
        filters: {
          includeTestSubmissions: false,
          createdFrom: "2026-01-01",
          createdTo: undefined,
          modifiedFrom: undefined,
          modifiedTo: undefined,
          startedFrom: undefined,
          startedTo: undefined,
          completedFrom: undefined,
          completedTo: undefined,
        },
      });
    });

    expect(mockTrackFeatureUsage).toHaveBeenCalledWith(
      "export",
      "submissions_export",
      {
        format_key: "csv",
        export_format_id: "csv-1",
        export_target: "Submissions",
        export_name: "CSV",
      },
    );
  });

  it("keeps the dialog open on success until Done is clicked", async () => {
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /done/i })).toBeDefined();
    });
    expect(mockOnOpenChange).not.toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByRole("button", { name: /done/i }));
    expect(mockOnOpenChange).toHaveBeenCalledWith(false);
  });

  it("does not track analytics when onExport returns failure", async () => {
    mockOnExport.mockResolvedValue({
      succeeded: false,
      message: "Export format is not supported.",
    });
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    await waitFor(() => {
      expect(screen.getByText("Export format is not supported.")).toBeDefined();
    });
    expect(mockTrackFeatureUsage).not.toHaveBeenCalled();
  });

  it("retries a plain export failure with Export, never Prepare and retry", async () => {
    // Arrange
    mockOnExport.mockResolvedValue({
      succeeded: false,
      message: "Export format is not supported.",
    });
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    // Act
    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));
    await screen.findByText("Export format is not supported.");

    // Assert
    expect(screen.getByRole("button", { name: /^export$/i })).toBeDefined();
    expect(
      screen.queryByRole("button", {
        name: /prepare and retry|prepare for export/i,
      }),
    ).toBeNull();
  });

  it("shows prepare recovery when export fails with a backfill message", async () => {
    mockOnExport.mockResolvedValue({
      succeeded: false,
      message:
        "No processed flattened submissions found. Run admin backfill to populate the reporting read model before exporting.",
    });
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    expect(
      await screen.findByRole("button", { name: "Prepare and retry" }),
    ).toBeDefined();
    expect(screen.getByText(/Prepare required|Export failed/i)).toBeDefined();
    expect(
      screen.queryByRole("button", { name: /prepare for export/i }),
    ).toBeNull();
    expect(screen.queryByLabelText(/Full recompile/i)).toBeNull();
  });

  it("shows empty completed error without prepare recovery", async () => {
    mockOnExport.mockResolvedValue({
      succeeded: false,
      message:
        "No completed submissions are available to export for this form. Incomplete drafts are not included in the reporting export.",
    });
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/No completed submissions are available to export/i),
      ).toBeDefined();
    });
    expect(
      screen.queryByRole("button", { name: /prepare for export/i }),
    ).toBeNull();
    expect(screen.getByRole("button", { name: /^export$/i })).toBeDefined();
  });

  it("says incomplete submissions are updated first unless only Complete is selected", async () => {
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    expect(
      screen.getByText(/Incomplete submissions are updated first/i),
    ).toBeDefined();
    expect(latestPanelProps?.desktopType).toBe("complex");
  });

  it("refreshes incomplete submissions before download", async () => {
    let resolveRefresh: (value: unknown) => void = () => undefined;
    mockRefreshIncompleteSubmissionsAction.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRefresh = resolve;
        }),
    );

    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /updating submissions/i }),
      ).toBeDefined();
    });
    expect(
      screen.getByText(/Updating incomplete submissions, then generating/i),
    ).toBeDefined();
    expect(latestPanelProps?.dismissible).toBe(false);
    expect(mockOnExport).not.toHaveBeenCalled();

    resolveRefresh(
      Result.success({ kind: "refreshed", failed: 0, finished: true }),
    );

    await waitFor(() => {
      expect(screen.getByText("CSV file downloaded")).toBeDefined();
    });
    expect(mockRefreshIncompleteSubmissionsAction).toHaveBeenCalledWith("100");
    expect(mockOnExport).toHaveBeenCalled();
    // The refresh is backfill only; it never recompiles the schema.
    expect(mockPrepareReportingExportAction).not.toHaveBeenCalled();
  });

  it("does not refresh incomplete submissions when only Complete is selected", async () => {
    render(
      <ExportSubmissionsDialog
        {...createProps({ listFilters: { collectionStatus: ["complete"] } })}
      />,
    );
    await waitForReady();

    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    await waitFor(() => {
      expect(mockOnExport).toHaveBeenCalled();
    });
    expect(mockRefreshIncompleteSubmissionsAction).not.toHaveBeenCalled();
  });

  it("does not download when the refresh fails", async () => {
    mockRefreshIncompleteSubmissionsAction.mockResolvedValue(
      Result.error("Failed to backfill submissions."),
    );
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    await waitFor(() => {
      expect(screen.getByText("Failed to backfill submissions.")).toBeDefined();
    });
    expect(mockOnExport).not.toHaveBeenCalled();
  });

  it("still exports when the user cannot update submissions, and says so", async () => {
    mockRefreshIncompleteSubmissionsAction.mockResolvedValue(
      Result.success({ kind: "skipped" }),
    );
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    await waitFor(() => {
      expect(mockOnExport).toHaveBeenCalled();
    });
    expect(
      await screen.findByText(
        /Incomplete submissions are as of their last update\./i,
      ),
    ).toBeDefined();
  });

  it("warns after download when some incomplete submissions failed to update", async () => {
    mockRefreshIncompleteSubmissionsAction.mockResolvedValue(
      Result.success({ kind: "refreshed", failed: 2, finished: true }),
    );
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    expect(
      await screen.findByText(/2 incomplete submissions could not be updated/i),
    ).toBeDefined();
    expect(mockOnExport).toHaveBeenCalled();
  });

  it("shows prepare CTA when schema is missing on open", async () => {
    mockListFormReportingLocalesAction.mockResolvedValue(
      Result.error(
        "Form schema has not been compiled for this form. Compile the schema first.",
      ),
    );
    render(<ExportSubmissionsDialog {...createProps()} />);

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /prepare for export/i }),
      ).toBeDefined();
    });
    expect(screen.getByText(/Prepare required/i)).toBeDefined();
    expect(screen.queryByRole("button", { name: /^export$/i })).toBeNull();
    expect(screen.queryByText("Export format")).toBeNull();
    expect(screen.queryByText("Completion")).toBeNull();
    expect(screen.queryByText("Include test submissions")).toBeNull();
    expect(
      screen.getByText(/one-time prepare step before you can export/i),
    ).toBeDefined();
  });

  it("surfaces unexpected readiness failures without export controls", async () => {
    mockListFormReportingLocalesAction.mockResolvedValue(
      Result.error("Reporting service unavailable"),
    );
    render(<ExportSubmissionsDialog {...createProps()} />);

    await waitFor(() => {
      expect(screen.getByText("Reporting service unavailable")).toBeDefined();
    });
    expect(screen.queryByRole("button", { name: /^export$/i })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /prepare for export/i }),
    ).toBeNull();
    expect(screen.queryByText("Export format")).toBeNull();
    expect(screen.queryByText("Completion")).toBeNull();
    expect(screen.queryByText("Include test submissions")).toBeNull();
  });

  it("runs prepare then returns to ready with success feedback", async () => {
    mockListFormReportingLocalesAction
      .mockResolvedValueOnce(
        Result.error("Form schema has not been compiled for this form."),
      )
      .mockResolvedValueOnce(Result.success(["default", "es"]));

    render(<ExportSubmissionsDialog {...createProps()} />);

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /prepare for export/i }),
      ).toBeDefined();
    });

    fireEvent.click(
      screen.getByRole("button", { name: /prepare for export/i }),
    );

    await waitFor(() => {
      expect(mockPrepareReportingExportAction).toHaveBeenCalledWith("100", {
        fullRecompile: false,
      });
    });
    await waitForReady();
    expect(screen.getByText("Ready to export")).toBeDefined();
    expect(screen.getByText(/You can export now/)).toBeDefined();
    expect(
      screen.queryByRole("button", { name: /prepare for export/i }),
    ).toBeNull();
  });

  it("keeps a partial backfill out of Ready after reopening", async () => {
    mockListFormReportingLocalesAction
      .mockResolvedValueOnce(
        Result.error("Form schema has not been compiled for this form."),
      )
      .mockResolvedValueOnce(Result.success(["default"]));
    mockPrepareReportingExportAction.mockResolvedValue({
      ...Result.error("4 processed, 0 skipped, 2 failed."),
      step: "backfill",
      traceId: "partial-ref",
    });

    const { rerender } = render(<ExportSubmissionsDialog {...createProps()} />);
    fireEvent.click(
      await screen.findByRole("button", { name: /prepare for export/i }),
    );

    await screen.findByText("Rebuild failed during submission processing");
    rerender(<ExportSubmissionsDialog {...createProps({ open: false })} />);
    rerender(<ExportSubmissionsDialog {...createProps()} />);
    expect(
      await screen.findByText("4 processed, 0 skipped, 2 failed."),
    ).toBeDefined();
    expect(
      screen.getByText(/Some submissions are missing from reporting data/),
    ).toBeDefined();
    expect(screen.getByRole("button", { name: "Retry rebuild" })).toBeDefined();
    expect(screen.queryByRole("button", { name: /^export$/i })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /prepare for export/i }),
    ).toBeNull();
  });

  it("does not show prepare CTA in ready when schema is already compiled", async () => {
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    expect(
      screen.queryByRole("button", { name: /prepare for export/i }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: /rebuild reporting data/i }),
    ).toBeDefined();
  });

  it("blocks a retained schema when rows exist but the selected plan is unverified", async () => {
    // Arrange
    await openRetainedConflict();

    // Act
    fireEvent.submit(
      screen
        .getByRole("heading", { name: "Export submissions" })
        .closest("form")!,
    );

    // Assert
    expect(
      screen.queryByRole("button", { name: /^export$|back to export/i }),
    ).toBeNull();
    expect(
      screen.getByText("Rebuild stopped: two questions map to the same column"),
    ).toBeDefined();
    expect(screen.getByRole("button", { name: "Rebuild again" })).toBeDefined();
    fireEvent.click(
      screen.getByRole("button", { name: "Which questions conflict" }),
    );
    expect(
      screen.getByText("The alias has conflicting meanings."),
    ).toBeDefined();
    expect(mockOnExport).not.toHaveBeenCalled();
    expect(mockRefreshIncompleteSubmissionsAction).not.toHaveBeenCalled();
    expect(mockPrepareReportingExportAction).toHaveBeenCalledTimes(1);
  });

  it("discards a downloaded previous-schema file when the format changes", async () => {
    // Arrange
    const request = stubAttachments();
    await openRetainedConflict();
    fireEvent.click(
      screen.getByRole("button", { name: "Download with previous schema" }),
    );
    await screen.findByRole("button", { name: /^Save file again/ });

    // Act
    fireEvent.change(screen.getByTestId("export-submissions-format"), {
      target: { value: "json-1" },
    });

    // Assert
    expect(
      screen.queryByRole("button", { name: /^Save file again/ }),
    ).toBeNull();
    expect(screen.queryByText("Your download should start.")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Download with previous schema" }),
    );
    await screen.findByRole("button", { name: /^Save file again/ });
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1][0]).toContain("format=json");
    expect(vi.mocked(downloads.initiateFileDownload).mock.lastCall?.[1]).toBe(
      "old.json",
    );
  });

  it("waits for the restored schema's French locale before downloading the selected codebook", async () => {
    // Arrange
    (await openRetainedConflict()).unmount();
    const locales = Promise.withResolvers<Result<string[]>>();
    mockListFormReportingLocalesAction.mockReturnValueOnce(locales.promise);
    const request = stubAttachments();
    render(<ExportSubmissionsDialog {...createProps({ listFilters: { locale: "fr" } })} />);
    fireEvent.change(screen.getByTestId("export-submissions-format"), {
      target: { value: "cb-shoji" },
    });
    const download = () => screen.getByRole("button", { name: "Download with previous schema" });

    // Act & Assert
    fireEvent.click(download());
    expect(request).not.toHaveBeenCalled();
    locales.resolve(Result.success(["default", "fr"]));
    await waitFor(() => expect((screen.getByTestId("export-submissions-locale") as HTMLSelectElement).value).toBe("fr"));
    expect(screen.queryByText("Ready to export")).toBeNull();
    fireEvent.click(download());
    expect(request.mock.calls[0][0]).toContain("locale=fr");
    await screen.findByText("Your download should start.");
  });

  it("hides Rebuild reporting data from a user who cannot edit forms", async () => {
    render(<ExportSubmissionsDialog {...createProps({ canRebuild: false })} />);
    await waitForReady();

    expect(
      screen.queryByRole("button", { name: /rebuild reporting data/i }),
    ).toBeNull();
  });

  it("enters rebuild mode from ready and returns without preparing", async () => {
    mockListFormReportingLocalesAction
      .mockResolvedValueOnce(
        Result.error("Form schema has not been compiled for this form."),
      )
      .mockResolvedValue(Result.success(["default", "es"]));

    render(<ExportSubmissionsDialog {...createProps()} />);

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /prepare for export/i }),
      ).toBeDefined();
    });
    fireEvent.click(
      screen.getByRole("button", { name: /prepare for export/i }),
    );
    await waitForReady();
    expect(screen.getByText("Ready to export")).toBeDefined();

    fireEvent.click(
      screen.getByRole("button", { name: /rebuild reporting data/i }),
    );

    expect(screen.getByText("Rebuild reporting data")).toBeDefined();
    expect(screen.queryByText("Prepare required")).toBeNull();
    expect(
      screen.getByRole("button", { name: /prepare for export/i }),
    ).toBeDefined();
    expect(
      screen.getByRole("button", { name: /back to export/i }),
    ).toBeDefined();
    expect(screen.getByLabelText(/Full recompile/i)).toBeDefined();
    expect(screen.queryByText("Export format")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /back to export/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^export$/i })).toBeDefined();
    });
    expect(screen.getByText("Ready to export")).toBeDefined();
    // Initial prepare only — rebuild enter/exit must not call prepare again.
    expect(mockPrepareReportingExportAction).toHaveBeenCalledTimes(1);
  });

  async function confirmInDialog() {
    const confirm = await screen.findByRole("alertdialog");
    fireEvent.click(
      within(confirm).getByRole("button", { name: /run full recompile/i }),
    );
  }

  async function requestFullRecompile() {
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();
    mockPrepareReportingExportAction.mockClear();
    fireEvent.click(
      screen.getByRole("button", { name: /rebuild reporting data/i }),
    );
    fireEvent.click(screen.getByLabelText(/Full recompile/i));
    fireEvent.click(
      screen.getByRole("button", { name: /prepare for export/i }),
    );
    return screen.findByRole("alertdialog");
  }

  it("explains what a full recompile changes before it starts", async () => {
    // Act
    const confirm = await requestFullRecompile();

    // Assert
    expect(confirm.textContent).toMatch(
      /historical columns and category IDs may change/i,
    );
    expect(confirm.textContent).toMatch(
      /completed and incomplete submissions/i,
    );
    expect(confirm.textContent).toMatch(/original answers are not changed/i);
    expect(mockPrepareReportingExportAction).not.toHaveBeenCalled();
  });

  it("does not recompile when the confirmation is cancelled", async () => {
    // Arrange
    const confirm = await requestFullRecompile();

    // Act
    fireEvent.click(within(confirm).getByRole("button", { name: /cancel/i }));

    // Assert
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(mockPrepareReportingExportAction).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Full recompile/i)).toBeDefined();
  });

  it("lists failed submissions after a rebuild that finished with failed rows", async () => {
    // Arrange
    mockPrepareReportingExportAction.mockResolvedValue({
      ...Result.error(
        "Completed submissions: 3 processed, 0 skipped, 1 failed.",
      ),
      step: "backfill",
      partial: true,
      failed: 1,
      failedSubmissionIds: ["11"],
      traceId: "partial-ref",
    });
    const confirm = await requestFullRecompile();

    // Act
    fireEvent.click(
      within(confirm).getByRole("button", { name: /run full recompile/i }),
    );

    // Assert
    expect(
      await screen.findByText("Rebuild finished with failed submissions"),
    ).toBeDefined();
    fireEvent.click(
      screen.getByRole("button", { name: /failed submissions \(1\)/i }),
    );
    expect(screen.getByText("11")).toBeDefined();
    expect(mockPrepareReportingExportAction).toHaveBeenCalledTimes(1);
  });

  it("runs full recompile once the editor confirms", async () => {
    const confirm = await requestFullRecompile();
    fireEvent.click(
      within(confirm).getByRole("button", { name: /run full recompile/i }),
    );

    await waitFor(() => {
      expect(mockPrepareReportingExportAction).toHaveBeenCalledWith("100", {
        fullRecompile: true,
      });
    });
    await waitForReady();
  });

  it("offers a retry and support reference after a destructive rebuild fails", async () => {
    mockPrepareReportingExportAction.mockResolvedValue({
      ...Result.error("Reporting service unavailable"),
      step: "backfill",
      traceId: "batch-ref",
    });
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    fireEvent.click(
      screen.getByRole("button", { name: /rebuild reporting data/i }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /prepare for export/i }),
    );

    await waitFor(() => {
      expect(screen.getByText("Reporting service unavailable")).toBeDefined();
    });
    expect(
      screen.getByText("Rebuild failed during submission processing"),
    ).toBeDefined();
    expect(
      screen.getByRole("button", { name: "Copy support reference" }),
    ).toBeDefined();
    expect(screen.getByRole("button", { name: "Retry rebuild" })).toBeDefined();
    fireEvent.click(screen.getByLabelText(/Full recompile/i));
    expect(
      screen.getByRole("button", { name: "Run full recompile" }),
    ).toBeDefined();
    expect(
      screen.queryByRole("button", {
        name: /back to export|previous schema|prepare for export/i,
      }),
    ).toBeNull();
    expect(screen.getByLabelText(/Full recompile/i)).toBeDefined();
  });

  it("keeps Back to export when a rebuild is refused before it starts", async () => {
    // Arrange
    mockPrepareReportingExportAction.mockResolvedValue({
      ...Result.error("A full recompile needs permission to edit forms."),
      step: "refused",
    });
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    // Act
    fireEvent.click(
      screen.getByRole("button", { name: /rebuild reporting data/i }),
    );
    fireEvent.click(screen.getByLabelText(/Full recompile/i));
    fireEvent.click(
      screen.getByRole("button", { name: /prepare for export/i }),
    );
    await confirmInDialog();
    await screen.findByText("Preparation did not start");

    // Assert
    fireEvent.click(screen.getByRole("button", { name: /back to export/i }));
    await waitForReady();
  });

  it("shows a later export error, not an earlier refusal, after Back to export", async () => {
    // Arrange
    mockPrepareReportingExportAction.mockResolvedValue({
      ...Result.error("A full recompile needs permission to edit forms."),
      step: "refused",
    });
    mockOnExport.mockResolvedValue({ succeeded: false, message: "Disk full." });
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();
    fireEvent.click(
      screen.getByRole("button", { name: /rebuild reporting data/i }),
    );
    fireEvent.click(screen.getByLabelText(/Full recompile/i));
    fireEvent.click(
      screen.getByRole("button", { name: /prepare for export/i }),
    );
    await confirmInDialog();
    await screen.findByText("Preparation did not start");

    // Act
    fireEvent.click(screen.getByRole("button", { name: /back to export/i }));
    await waitForReady();
    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    // Assert
    expect(await screen.findByText("Disk full.")).toBeDefined();
    expect(screen.queryByText("Preparation did not start")).toBeNull();
  });

  it("hides full recompile option when schema is missing on open", async () => {
    mockListFormReportingLocalesAction.mockResolvedValue(
      Result.error(
        "Form schema has not been compiled for this form. Compile the schema first.",
      ),
    );
    render(<ExportSubmissionsDialog {...createProps()} />);

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /prepare for export/i }),
      ).toBeDefined();
    });
    expect(screen.queryByLabelText(/Full recompile/i)).toBeNull();
    expect(
      screen.queryByRole("button", { name: /rebuild reporting data/i }),
    ).toBeNull();
  });

  it("blocks outside interact and escape while exporting", async () => {
    let resolveExport: (value: { succeeded: boolean }) => void = () =>
      undefined;
    mockOnExport.mockImplementation(
      () =>
        new Promise<{ succeeded: boolean }>((resolve) => {
          resolveExport = resolve;
        }),
    );

    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /exporting/i })).toBeDefined();
    });

    latestPanelProps?.onOpenChange(false);
    expect(mockOnOpenChange).not.toHaveBeenCalled();

    resolveExport({ succeeded: true });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /done/i })).toBeDefined();
    });
  });

  it("allows dismiss while ready", async () => {
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    latestPanelProps?.onOpenChange(false);
    expect(mockOnOpenChange).toHaveBeenCalledWith(false);
  });

  it("does not track analytics when onExport rejects", async () => {
    mockOnExport.mockRejectedValue(new Error("export failed"));
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    await waitFor(() => {
      expect(mockOnExport).toHaveBeenCalled();
    });
    expect(mockTrackFeatureUsage).not.toHaveBeenCalled();
  });

  it("hides row filters and shows codebook note when codebook is selected", async () => {
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    fireEvent.change(screen.getByTestId("export-submissions-format"), {
      target: { value: "cb-native" },
    });

    expect(screen.getByText(/submission filters don't apply/i)).toBeDefined();
    expect(screen.queryByText("Include test submissions")).toBeNull();
  });

  it("hides locale field for submission formats", async () => {
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    expect(screen.queryByText("Language")).toBeNull();
  });

  it("hides locale field for native codebook", async () => {
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    fireEvent.change(screen.getByTestId("export-submissions-format"), {
      target: { value: "cb-native" },
    });

    expect(screen.queryByText("Language")).toBeNull();
  });

  it("exports native codebook without locale", async () => {
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    fireEvent.change(screen.getByTestId("export-submissions-format"), {
      target: { value: "cb-native" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    await waitFor(() => {
      expect(mockOnExport).toHaveBeenCalledWith(
        expect.objectContaining({
          formatKey: "codebook",
          filters: {},
        }),
      );
    });
  });

  it("defaults Shoji codebook locale to default and sends it on export", async () => {
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    fireEvent.change(screen.getByTestId("export-submissions-format"), {
      target: { value: "cb-shoji" },
    });

    await waitFor(() => {
      const localeSelect = screen.getByTestId(
        "export-submissions-locale",
      ) as HTMLSelectElement;
      expect(localeSelect.value).toBe("default");
      expect(
        Array.from(localeSelect.options).map((option) => option.text),
      ).toEqual(["English en", "Spanish es", "French fr"]);
    });

    fireEvent.change(screen.getByTestId("export-submissions-locale"), {
      target: { value: "es" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    await waitFor(() => {
      expect(mockOnExport).toHaveBeenCalledWith(
        expect.objectContaining({
          formatKey: "codebook-shoji",
          filters: { locale: "es" },
        }),
      );
    });
  });

  it("hides locale field for Shoji codebook when allowedFilters omits locale", async () => {
    render(
      <ExportSubmissionsDialog
        {...createProps({
          groups: [
            {
              target: "Codebook" as ExportTarget,
              label: "Codebook",
              options: [
                {
                  exportFormatId: "cb-shoji",
                  formatKey: "codebook-shoji",
                  label: "Shoji (Crunch.io)",
                  fallbackExtension: "json",
                  exportTarget: "Codebook" as ExportTarget,
                  profile: "Shoji",
                  allowedFilters: [],
                },
              ],
            },
          ],
        })}
      />,
    );
    await waitForReady();

    expect(screen.queryByText("Language")).toBeNull();
  });

  it("shows locale field for Shoji codebook", async () => {
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    fireEvent.change(screen.getByTestId("export-submissions-format"), {
      target: { value: "cb-shoji" },
    });

    expect(screen.getByText("Language")).toBeDefined();
    await waitFor(() => {
      expect(mockListFormReportingLocalesAction).toHaveBeenCalledWith("100");
    });
  });

  it("prefills filters from listFilters", async () => {
    render(
      <ExportSubmissionsDialog
        {...createProps({
          listFilters: {
            includeTestSubmissions: true,
            collectionStatus: ["in_progress"],
            createdFrom: "2026-03-01",
            createdTo: "2026-03-15",
            startedFrom: "2026-03-05",
            startedTo: "2026-03-10",
          },
        })}
      />,
    );
    await waitForReady();

    expect(
      (screen.getAllByLabelText("From")[0] as HTMLInputElement).value,
    ).toBe("2026-03-01");
    expect(
      (screen.getAllByLabelText("From")[2] as HTMLInputElement).value,
    ).toBe("2026-03-05");
    expect((screen.getAllByLabelText("To")[2] as HTMLInputElement).value).toBe(
      "2026-03-10",
    );
    expect(
      (screen.getByLabelText("Include test submissions") as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect(screen.getByRole("button", { name: /status/i })).toBeDefined();
  });

  it("re-prefills grid filters including startedAt after close and reopen", async () => {
    const listFilters = {
      createdFrom: "2026-04-01",
      createdTo: "2026-04-02",
      startedFrom: "2026-04-03",
      startedTo: "2026-04-04",
      completedFrom: "2026-04-05",
      completedTo: "2026-04-06",
      collectionStatus: ["in_progress"],
    };

    const { rerender } = render(
      <ExportSubmissionsDialog {...createProps({ open: true, listFilters })} />,
    );
    await waitForReady();

    expect(
      (screen.getAllByLabelText("From")[2] as HTMLInputElement).value,
    ).toBe("2026-04-03");

    fireEvent.change(screen.getAllByLabelText("From")[2], {
      target: { value: "2026-01-01" },
    });
    expect(
      (screen.getAllByLabelText("From")[2] as HTMLInputElement).value,
    ).toBe("2026-01-01");

    fireEvent.change(screen.getByTestId("export-submissions-format"), {
      target: { value: "cb-native" },
    });
    expect(screen.queryByText("Started at")).toBeNull();

    rerender(
      <ExportSubmissionsDialog
        {...createProps({
          open: false,
          listFilters: { ...listFilters },
        })}
      />,
    );
    rerender(
      <ExportSubmissionsDialog
        {...createProps({
          open: true,
          listFilters: { ...listFilters },
        })}
      />,
    );
    await waitForReady();

    expect(screen.getByText("Started at")).toBeDefined();
    expect(
      (screen.getByTestId("export-submissions-format") as HTMLSelectElement)
        .value,
    ).toBe("csv-1");
    expect(
      (screen.getAllByLabelText("From")[0] as HTMLInputElement).value,
    ).toBe("2026-04-01");
    expect(
      (screen.getAllByLabelText("From")[2] as HTMLInputElement).value,
    ).toBe("2026-04-03");
    expect((screen.getAllByLabelText("To")[2] as HTMLInputElement).value).toBe(
      "2026-04-04",
    );
  });

  it("prefills locale when Shoji codebook is selected", async () => {
    render(
      <ExportSubmissionsDialog
        {...createProps({
          listFilters: {
            locale: "fr",
          },
        })}
      />,
    );
    await waitForReady();

    fireEvent.change(screen.getByTestId("export-submissions-format"), {
      target: { value: "cb-shoji" },
    });

    await waitFor(() => {
      expect(
        (screen.getByTestId("export-submissions-locale") as HTMLSelectElement)
          .value,
      ).toBe("fr");
    });
  });

  it("calls onOpenChange(false) when cancel is clicked", async () => {
    render(<ExportSubmissionsDialog {...createProps()} />);
    await waitForReady();

    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));

    expect(mockOnOpenChange).toHaveBeenCalledWith(false);
  });

  it("disables form elements while exporting", async () => {
    render(<ExportSubmissionsDialog {...createProps({ isExporting: true })} />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /exporting/i })).toBeDefined();
    });

    expect(
      (screen.getByRole("button", { name: /exporting/i }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: /cancel/i }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});
