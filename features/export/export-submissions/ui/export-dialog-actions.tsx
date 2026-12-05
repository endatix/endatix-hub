"use client";

import { Button } from "@/components/ui/button";
import { ResponsivePanelFooter } from "@/components/ui/responsive-panel";
import { Spinner } from "@/components/loaders/spinner";
import type { RefObject } from "react";
import type { ExportDialogPhase } from "../export-dialog-phase";

interface ExportDialogActionsProps {
  phase: ExportDialogPhase;
  busy: boolean;
  isExporting: boolean;
  showPrepareCta: boolean;
  prepareLabel: string;
  showExportSubmit: boolean;
  showBackToExport: boolean;
  canExport: boolean;
  includingIncomplete: boolean;
  exportButtonRef: RefObject<HTMLButtonElement | null>;
  /** The Prepare button, which the Full recompile confirmation focuses when it closes. */
  prepareButtonRef?: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onCancel: () => void;
  onBackToExport: () => void;
  onPrepare: () => void;
}

type PrimaryActionProps = Omit<
  ExportDialogActionsProps,
  "showBackToExport" | "onClose" | "onCancel" | "onBackToExport"
>;

/** A spinner beside the stage that is running. */
function Running({ label }: Readonly<{ label: string }>) {
  return (
    <>
      <Spinner className="mr-2 h-4 w-4" />
      {label}
    </>
  );
}

function PrepareButton({
  phase,
  busy,
  prepareLabel,
  prepareButtonRef,
  onPrepare,
}: Readonly<PrimaryActionProps>) {
  return (
    <Button
      ref={prepareButtonRef}
      type="button"
      onClick={onPrepare}
      disabled={busy}
    >
      {phase === "preparing" ? <Running label="Preparing…" /> : prepareLabel}
    </Button>
  );
}

function PrimaryActionButton(props: Readonly<PrimaryActionProps>) {
  const { phase, busy, isExporting, showExportSubmit, canExport } = props;
  const { includingIncomplete, exportButtonRef } = props;
  if (props.showPrepareCta) return <PrepareButton {...props} />;

  if (!showExportSubmit) {
    return null;
  }

  const isSubmitting = phase === "exporting" || isExporting;
  // The button names the stage that is running; the header says the rest.
  const submitLabel = includingIncomplete
    ? "Updating submissions…"
    : "Exporting…";

  return (
    <Button
      ref={exportButtonRef}
      type="submit"
      disabled={busy || !canExport || phase === "checking"}
    >
      {isSubmitting ? <Running label={submitLabel} /> : "Export"}
    </Button>
  );
}

export function ExportDialogActions(props: Readonly<ExportDialogActionsProps>) {
  const { phase, busy, showBackToExport, onClose, onCancel, onBackToExport } =
    props;
  if (phase === "success") {
    return (
      <ResponsivePanelFooter className="gap-2 sm:gap-2">
        <Button type="button" onClick={onClose}>
          Done
        </Button>
      </ResponsivePanelFooter>
    );
  }

  return (
    <ResponsivePanelFooter className="gap-2 sm:gap-2">
      {showBackToExport ? (
        <Button
          type="button"
          variant="outline"
          onClick={onBackToExport}
          disabled={busy}
        >
          Back to export
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={busy}
        >
          Cancel
        </Button>
      )}
      <PrimaryActionButton {...props} />
    </ResponsivePanelFooter>
  );
}
