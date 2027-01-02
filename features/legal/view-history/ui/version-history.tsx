"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type {
  LegalDocumentDetail,
  LegalDocumentKind,
} from "@/lib/endatix-api/legal/types";
import type { DraftWriter } from "../../shared/draft-writer";

const HistoryDialog = dynamic(
  () => import("./history-dialog").then((module) => module.HistoryDialog),
  { ssr: false },
);

/** What history needs from the draft: whether it holds work, and a way to put other text in it. */

export interface RestorableDraft extends Pick<DraftWriter, "hasUnsavedText"> {
  edit(text: string): void;
  flush(): void;
  snapshot(): { status: string };
}

export function VersionHistory({
  kind,
  draft,
  document,
  disabled,
}: Readonly<{
  kind: LegalDocumentKind;
  draft: RestorableDraft;
  document: LegalDocumentDetail;
  /** While the draft waits for the admin to settle a conflict. */
  disabled: boolean;
}>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
      >
        History
      </Button>
      {open && (
        <HistoryDialog
          kind={kind}
          draft={draft}
          document={document}
          disabled={disabled}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
