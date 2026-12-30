import { useState } from "react";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";

export type FirstPublishOptions = {
  /** The page read the form before anyone had published it. */
  awaitsFirstPublish: boolean;
  /** The draft as the page read it. */
  opened: FormDraft;
  /** The draft as this designer knows it now. */
  head: FormDraft;
};

/** Whether nobody has published the form yet. The page does not read the form again, so this keeps track. */
export function useFirstPublish({
  awaitsFirstPublish,
  opened,
  head,
}: FirstPublishOptions) {
  const [isPublished, setIsPublished] = useState(false);
  /** A colleague's publish shows in the live version that a newer read or save of the draft names. */
  const isFirstFor = (draft: FormDraft) =>
    awaitsFirstPublish &&
    !isPublished &&
    draft.activeNumber === opened.activeNumber;
  return {
    isFirstPublish: isFirstFor(head),
    isFirstFor,
    /** Some version of the form went live. */
    onFormPublished: () => setIsPublished(true),
  };
}
