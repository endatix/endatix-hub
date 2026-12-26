import { formatDetailsDateTime } from "@/lib/date-utils";
import type { PublishView } from "../publish-view";

type LiveView = Extract<PublishView, { step: "live" }>;

/** What went live: when, and the author's note. */
export function PublishReceipt({
  view: { run, note, isNoteSaved },
}: Readonly<{ view: LiveView }>) {
  if (!run.committedAt && !note) return null;
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-md border p-3 text-sm">
      {run.committedAt && (
        <>
          <dt className="text-muted-foreground">Published</dt>
          <dd>{formatDetailsDateTime(run.committedAt)}</dd>
        </>
      )}
      {note && (
        <>
          <dt className="text-muted-foreground">Note</dt>
          <dd className="max-h-32 overflow-y-auto wrap-anywhere whitespace-pre-wrap">
            {isNoteSaved
              ? note
              : "Your note may not be saved with this version: it was already being published, or live."}
          </dd>
        </>
      )}
    </dl>
  );
}
