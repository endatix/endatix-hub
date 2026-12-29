"use client";

import { Button } from "@/components/ui/button";
import type { OpenFormDraft } from "./use-form-draft";
import { whenEdited } from "./when-edited";

/** Says that edits came back by themselves, and takes them back out if the author did not want them. */
export function RestoredNotice({
  editedAt,
  undo,
  dismiss,
}: Readonly<NonNullable<OpenFormDraft["restored"]>>) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b bg-muted px-4 py-2 text-sm">
      <output>
        Restored your edits from {whenEdited(editedAt)} that were not saved.
      </output>
      <Button size="sm" variant="outline" onClick={() => void undo()}>
        Undo
      </Button>
      <Button size="sm" variant="ghost" onClick={dismiss}>
        Dismiss
      </Button>
    </div>
  );
}
