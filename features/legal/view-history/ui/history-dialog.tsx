"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  LegalDocumentDetail,
  LegalDocumentKind,
  LegalVersionEntry,
  LegalVersionText,
} from "@/lib/endatix-api/legal/types";
import { Result, type ResultType } from "@/lib/result";
import { LEGAL_DOCUMENT_NAMES } from "../../shared/legal-document-kind";
import { readLegalVersionAction } from "../../shared/read-legal-version.action";
import { EffectiveDate } from "../../ui/effective-date";
import { ReplaceDraftDialog } from "./replace-draft-dialog";
import { useVersions } from "./use-versions";
import type { RestorableDraft } from "./version-history";

const FAILED = "Could not load that version.";
const CONFLICTED =
  "Someone else changed the draft while this version loaded, so your text was not replaced. Close this and settle the conflict first.";

function VersionRow({
  version,
  disabled,
  onRestore,
}: Readonly<{
  version: LegalVersionEntry;
  disabled: boolean;
  onRestore: () => void;
}>) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div className="text-sm">
        <p className="font-medium">
          v{version.number} ·{" "}
          {version.change === "material" ? "Material" : "Minor"}
        </p>
        <p className="text-muted-foreground">
          Published <EffectiveDate value={version.publishedAt} /> by{" "}
          {version.publishedByName ?? "a removed user"}
        </p>
        <p className="text-muted-foreground">
          In force from <EffectiveDate value={version.effectiveAt} />
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        aria-label={`Start a draft from v${version.number}`}
        onClick={onRestore}
      >
        Start a draft from this version
      </Button>
    </li>
  );
}

function useRestore(
  kind: LegalDocumentKind,
  draft: RestorableDraft,
  document: LegalDocumentDetail,
  onClose: () => void,
) {
  const [asked, setAsked] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function restore(number: number) {
    setAsked(undefined);
    setBusy(true);
    setError(undefined);
    const result = await readLegalVersionAction(kind, number).catch(
      (): ResultType<LegalVersionText> => Result.error(FAILED),
    );
    setBusy(false);
    if (Result.isError(result)) return setError(result.message);
    if (draft.snapshot().status === "conflict") return setError(CONFLICTED);

    draft.edit(result.value.markdown);
    draft.flush();
    toast.success(
      `Draft started from v${number}. It publishes as a new version, v${document.publishedNumber + 1}.`,
    );
    onClose();
  }

  const holdsWork = document.hasUnpublishedChanges || draft.hasUnsavedText;
  return {
    asked,
    busy,
    error,
    ask: (number: number) =>
      holdsWork ? setAsked(number) : void restore(number),
    confirm: () => asked !== undefined && void restore(asked),
    cancel: () => setAsked(undefined),
  };
}

function VersionList({
  kind,
  restoreError,
  disabled,
  onRestore,
}: Readonly<{
  kind: LegalDocumentKind;
  restoreError: string | undefined;
  disabled: boolean;
  onRestore: (number: number) => void;
}>) {
  const versions = useVersions(kind);
  const error = versions.error ?? restoreError;
  const empty = !versions.loading && !error && versions.items.length === 0;
  const older =
    !versions.loading &&
    versions.page > 0 &&
    versions.page < versions.totalPages;
  return (
    <>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {empty && <p className="text-sm">Nothing is published yet.</p>}
      <ul className="divide-y">
        {versions.items.map((version) => (
          <VersionRow
            key={version.number}
            version={version}
            disabled={disabled}
            onRestore={() => onRestore(version.number)}
          />
        ))}
      </ul>
      {versions.loading && (
        <p className="text-sm text-muted-foreground">Loading…</p>
      )}
      {older && (
        <Button type="button" variant="ghost" onClick={versions.loadOlder}>
          Show older versions
        </Button>
      )}
    </>
  );
}

export function HistoryDialog({
  kind,
  draft,
  document,
  disabled,
  onClose,
}: Readonly<{
  kind: LegalDocumentKind;
  draft: RestorableDraft;
  document: LegalDocumentDetail;
  disabled: boolean;
  onClose: () => void;
}>) {
  const restore = useRestore(kind, draft, document, onClose);
  // The version on its way replaces the draft: nobody types under it.
  const close = () => {
    if (!restore.busy) onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{LEGAL_DOCUMENT_NAMES[kind]} history</DialogTitle>
          <DialogDescription>
            Published versions never change.
          </DialogDescription>
        </DialogHeader>
        <VersionList
          kind={kind}
          restoreError={restore.error}
          disabled={disabled || restore.busy}
          onRestore={restore.ask}
        />
        {restore.asked !== undefined && (
          <ReplaceDraftDialog
            number={restore.asked}
            onConfirm={restore.confirm}
            onCancel={restore.cancel}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
