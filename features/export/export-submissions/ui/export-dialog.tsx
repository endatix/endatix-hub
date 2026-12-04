"use client";

import { Button } from "@/components/ui/button";
import {
  ResponsivePanel,
  ResponsivePanelBody,
  ResponsivePanelDescription,
  ResponsivePanelHeader,
  ResponsivePanelTitle,
} from "@/components/ui/responsive-panel";
import type { SubmissionExportListFilters } from "../../export-url";
import {
  useExportDialog,
  type ExportDialogSubmitArgs,
} from "../use-export-dialog.hook";
import type { TenantExportOptionGroup } from "../map-tenant-export-options";
import type { FacetedFilterGroup } from "@/components/table";
import type { RefObject } from "react";
import { ExportDialogActions } from "./export-dialog-actions";
import { ExportDialogFiltersForm } from "./export-dialog-filters-form";
import { ExportDialogPrepareOptions } from "./export-dialog-prepare-options";
import { ExportDialogStatusPanel } from "./export-dialog-status-panel";
import {
  FullRecompileConfirm,
  useFullRecompileConfirm,
} from "./full-recompile-confirm";

interface ExportSubmissionsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  formId: string;
  /** Grouped by export target (Submissions / Codebook) — same grouping as the former dropdown. */
  groups: TenantExportOptionGroup[];
  statusGroups: readonly FacetedFilterGroup[];
  listFilters?: SubmissionExportListFilters;
  /** Shows **Rebuild reporting data…**: only for users who may edit forms. */
  canRebuild: boolean;
  isExporting: boolean;
  onExport: (
    args: ExportDialogSubmitArgs,
  ) => Promise<{ succeeded: boolean; message?: string }>;
}

/** The export panel: checks the form is prepared, offers Prepare or Rebuild (with `canRebuild`), then downloads with the chosen format and filters. */
export function ExportSubmissionsDialog({
  open,
  onOpenChange,
  formId,
  groups,
  statusGroups,
  listFilters,
  canRebuild,
  isExporting,
  onExport,
}: Readonly<ExportSubmissionsDialogProps>) {
  const dialog = useExportDialog({
    open,
    onOpenChange,
    formId,
    groups,
    listFilters,
    canRebuild,
    isExporting,
    onExport,
  });
  const recompile = useFullRecompileConfirm(dialog);

  return (
    <ResponsivePanel
      open={open}
      onOpenChange={dialog.handleOpenChange}
      desktopType="complex"
      dismissible={!dialog.busy}
      onOpenAutoFocus={(event) => landOnExport(event, dialog.exportButtonRef)}
      sheetContentClassName="flex h-full flex-col"
      drawerContentClassName="flex flex-col"
    >
      <form
        onSubmit={dialog.handleSubmit}
        className="flex min-h-0 flex-1 flex-col"
      >
        <ResponsivePanelHeader className="gap-2">
          <ResponsivePanelTitle>Export submissions</ResponsivePanelTitle>
          <ResponsivePanelDescription aria-live="polite">
            {dialog.description}
          </ResponsivePanelDescription>
        </ResponsivePanelHeader>

        <ResponsivePanelBody>
          <ExportDialogStatusPanel
            {...dialog}
            exportName={dialog.selectedOption?.label}
          />

          {dialog.showPrepareOptions ? (
            <ExportDialogPrepareOptions
              fullRecompile={dialog.fullRecompile}
              onFullRecompileChange={dialog.setFullRecompile}
              disabled={dialog.busy}
            />
          ) : null}

          {dialog.showFiltersForm ? (
            <ExportDialogFiltersForm
              usingRetainedSchema={
                dialog.prepareFailure?.previousSchema === "retained"
              }
              groups={groups}
              statusGroups={statusGroups}
              showGroupLabels={dialog.showGroupLabels}
              exportFormatId={dialog.exportFormatId}
              onExportFormatIdChange={dialog.setExportFormatId}
              controlsLocked={dialog.controlsLocked}
              optionsEmpty={dialog.options.length === 0}
              showLocaleField={dialog.showLocaleField}
              localeSelectValue={dialog.localeSelectValue}
              localeSelectOptions={dialog.localeSelectOptions}
              onLocaleChange={dialog.setLocale}
              showRowFilters={dialog.showRowFilters}
              filterDraft={dialog.filterDraft}
              rangeErrors={dialog.rangeErrors}
              showCompletedAt={dialog.showCompletedAt}
              tablePrefill={listFilters}
              onPatchFilterDraft={dialog.patchFilterDraft}
              onDateRangeChange={dialog.setDateRange}
            />
          ) : null}

          {dialog.showRebuildEntry && (
            <RebuildEntry
              disabled={dialog.busy}
              onClick={dialog.enterRebuildMode}
            />
          )}
        </ResponsivePanelBody>

        <ExportDialogActions
          phase={dialog.phase}
          busy={dialog.busy}
          isExporting={isExporting}
          showPrepareCta={dialog.showPrepareCta}
          prepareLabel={dialog.prepareLabel}
          showExportSubmit={dialog.showExportSubmit}
          showBackToExport={dialog.showBackToExport}
          canExport={Boolean(dialog.selectedOption)}
          includingIncomplete={dialog.includingIncomplete}
          exportButtonRef={dialog.exportButtonRef}
          onClose={() => onOpenChange(false)}
          onCancel={() => dialog.handleOpenChange(false)}
          onBackToExport={dialog.exitRebuildMode}
          onPrepare={recompile.request}
          prepareButtonRef={recompile.confirm.returnFocusRef}
        />
      </form>
      <FullRecompileConfirm {...recompile.confirm} />
    </ResponsivePanel>
  );
}

export type { ExportSubmissionsDialogProps };

/**
 * Lands on Export so Enter exports with the prefilled choices. It is absent
 * for the prepare CTA and disabled while checking; Radix then focuses the
 * first control.
 */
function landOnExport(
  event: Event,
  exportButtonRef: RefObject<HTMLButtonElement | null>,
) {
  const exportButton = exportButtonRef.current;
  if (!exportButton || exportButton.disabled) return;
  event.preventDefault();
  exportButton.focus();
}

function RebuildEntry(
  props: Readonly<{ disabled: boolean; onClick: () => void }>,
) {
  return (
    <div className="flex justify-start">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="-ml-3 text-muted-foreground"
        {...props}
      >
        Rebuild reporting data…
      </Button>
    </div>
  );
}
