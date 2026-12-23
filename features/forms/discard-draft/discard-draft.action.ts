"use server";

import { Permissions } from "@/features/auth/authorization";
import type { GuardedDiscard } from "@/lib/endatix-api/forms/drafts";
import type { DiscardResult } from "@/lib/survey-features/draft-autosave/controller";
import {
  designerForms,
  movedDraft,
  type DesignerOwner,
} from "../edit-draft/designer-access.server";
import { draftFailure } from "../edit-draft/draft-failure.server";

/** Resets the draft to the live version the author was shown. `stale`: the draft or that version has moved. */
export async function discardDraftAction(
  owner: DesignerOwner,
  reviewed: GuardedDiscard,
): Promise<DiscardResult> {
  const access = await designerForms(
    Permissions.Forms.Edit,
    "You don't have permission to edit this form.",
    owner,
  );
  if (!("forms" in access)) {
    const { needsSignIn, message } = access;
    return { kind: needsSignIn ? "auth" : "error", message };
  }

  const { forms } = access;
  const reply = await forms.drafts.discard(owner.formId, reviewed);
  if (reply.success) return { kind: "saved", head: reply.data };
  const head = await movedDraft(forms, owner.formId, reply);
  return head ? { kind: "stale", head } : draftFailure(reply, "discard");
}
