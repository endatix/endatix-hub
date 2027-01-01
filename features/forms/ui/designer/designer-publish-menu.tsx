"use client";

import type { ComponentProps } from "react";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { discardBlockedBy } from "../../discard-draft/discard-blocked-by";
import type { useFormDraft } from "../../edit-draft/use-form-draft";
import { PublishButton } from "../../publish-form/ui/publish-button";
import type { PublishForm } from "../../publish-form/use-publish-form";
import { PublishMenu } from "./publish-menu";

type Props = Pick<
  ComponentProps<typeof PublishMenu>,
  "isViewing" | "onViewingChange" | "trigger" | "onDiscard" | "phone"
> & {
  draft: Pick<
    ReturnType<typeof useFormDraft>,
    "owner" | "head" | "controller"
  > & {
    isUnsaved: boolean;
  };
  publishing: PublishForm;
  canPublish: boolean;
  hasJsonErrors: boolean;
};

/** A first publish needs no change: the form goes live as it is. */
const isPublishable = (
  { hasUnpublishedChanges }: FormDraft,
  { isFirstPublish }: PublishForm,
) => hasUnpublishedChanges || isFirstPublish;

/** Why the author cannot publish now; `undefined` when they can. */
function publishBlockedBy(state: {
  canPublish: boolean;
  hasJsonErrors: boolean;
  hasChanges: boolean;
}) {
  if (!state.canPublish)
    return "You don't have permission to publish this form.";
  if (state.hasJsonErrors) return "Fix the errors in the JSON editor first.";
  if (!state.hasChanges) return "The live form already matches this draft.";
  return undefined;
}

/** The designer's Publish button and its menu, by what the draft allows now. */
export function DesignerPublishMenu({
  draft: { owner, head, isUnsaved, controller },
  publishing,
  canPublish,
  hasJsonErrors,
  ...menu
}: Readonly<Props>) {
  const isPublishing = publishing.view.step === "publishing";
  return (
    <PublishMenu
      {...menu}
      publishButton={
        <PublishButton
          blockedBy={publishBlockedBy({
            canPublish,
            hasJsonErrors,
            hasChanges: isPublishable(head, publishing) || isUnsaved,
          })}
          isPublishing={isPublishing}
          isUnpublished={
            !publishing.isFirstPublish &&
            (head.hasUnpublishedChanges || isUnsaved)
          }
          onClick={publishing.open}
        />
      }
      canAct={!!controller}
      owner={owner}
      head={head}
      isUnsaved={isUnsaved}
      isPublishing={isPublishing || publishing.isStarting}
      blockedBy={(isBusy) =>
        discardBlockedBy({
          head,
          isNeverPublished: publishing.isFirstPublish,
          isOnline: navigator.onLine,
          isUnsaved: isUnsaved || !controller?.isSaved,
          isPublishing: isBusy,
        })
      }
    />
  );
}
