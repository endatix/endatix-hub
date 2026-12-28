"use client";

import { Button } from "@/components/ui/button";
import { formatDetailsDateTime } from "@/lib/date-utils";
import type { OpenFormDraft } from "./use-form-draft";

const timeFormatter = new Intl.DateTimeFormat("en-US", { timeStyle: "short" });

/** The time alone for today, which is nearly always. */
function whenEdited(editedAt: number) {
  const date = new Date(editedAt);
  const isToday = date.toDateString() === new Date().toDateString();
  return isToday ? timeFormatter.format(date) : formatDetailsDateTime(date);
}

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
