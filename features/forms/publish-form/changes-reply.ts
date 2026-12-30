import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { DraftChanges } from "./draft-changes";
import type { JsonChanges } from "./json-changes.server";

/** `list` is rows for an author; `json` is changed lines, `null` when they are too long, or too much changed, to compare them. */
export type ChangesViews = { list: DraftChanges; json: JsonChanges | null };
export type ChangesView = keyof ChangesViews;

/** What was read, with the draft it was read from: it may not be the one the author is asked about. */
export type ChangesReply<TView extends ChangesView> = {
  draft: DraftObservation;
  changes: ChangesViews[TView];
};
