"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type {
  LegalDocumentDetail,
  LegalDocumentKind,
} from "@/lib/endatix-api/legal/types";
import type { DraftWriter } from "../../shared/draft-writer";

// The dialog brings the diff with it, so the editor loads it only when asked.
const PublishDialog = dynamic(
  () => import("./publish-dialog").then((module) => module.PublishDialog),
  { ssr: false },
);

export function PublishButton({
  kind,
  draft,
  document,
  disabledReason,
}: Readonly<{
  kind: LegalDocumentKind;
  draft: DraftWriter;
  document: LegalDocumentDetail;
  /** Why this admin cannot publish at all. */
  disabledReason?: string;
}>) {
  const [open, setOpen] = useState(false);
  const nothingNew = !document.hasUnpublishedChanges && !draft.hasUnsavedText;
  return (
    <>
      {disabledReason && (
        <p className="text-sm text-muted-foreground">{disabledReason}</p>
      )}
      <Button
        type="button"
        size="sm"
        disabled={Boolean(disabledReason) || nothingNew}
        onClick={() => setOpen(true)}
      >
        Publish…
      </Button>
      {open && (
        <PublishDialog
          kind={kind}
          draft={draft}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
