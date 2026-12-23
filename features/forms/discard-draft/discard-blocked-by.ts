import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";

type DiscardState = {
  head: FormDraft;
  isOnline: boolean;
  /** Something on screen is not in the draft yet. */
  isUnsaved: boolean;
  isPublishing: boolean;
};

/** Why the author cannot discard now; `undefined` when they can. */
export function discardBlockedBy({
  head,
  isOnline,
  isUnsaved,
  isPublishing,
}: DiscardState) {
  if (!head.activeNumber) return "This form has not been published yet.";
  if (!isOnline) return "You are offline.";
  if (isPublishing) return "Wait until publishing has ended.";
  if (isUnsaved) return "Your latest changes are not saved yet.";
  if (!head.hasUnpublishedChanges)
    return "The live form already matches this draft.";
  return undefined;
}
