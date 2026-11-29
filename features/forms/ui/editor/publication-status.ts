import type { DraftView } from "@/lib/survey-features/draft-autosave/controller";

type Head = Pick<DraftView["head"], "activeNumber" | "hasUnpublishedChanges">;

export function menuReasons(head: Head, status: DraftView["status"]) {
  if (head.activeNumber == null) return {view: "Nothing published to compare with", discard: "Nothing published to go back to"};
  const view = head.hasUnpublishedChanges ? "" : `No changes since v${head.activeNumber}`;
  if (status === "offline") return {view, discard: "Reconnect to discard"};
  if (status === "conflict" || status === "recovery") return {view, discard: "Resolve the conflicting save first"};
  if (status !== "saved") return {view, discard: "Wait until the draft is saved"};
  return {view, discard: view};
}

export function changesLabel(head: Head, count?: number) {
  if (head.activeNumber == null) return "The form’s first version goes live";
  const since = `since v${head.activeNumber}`;
  if (!head.hasUnpublishedChanges) return `None ${since}`;
  if (count === undefined) return `Unpublished changes ${since}`;
  return `${count} unpublished ${count === 1 ? "change" : "changes"} ${since}`;
}
