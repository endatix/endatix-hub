"use server";

import { Permissions } from "@/features/auth/authorization";
import type { GuardedDiscard } from "@/lib/endatix-api/forms/drafts";
import { publicationUnavailable } from "@/lib/endatix-api/forms/publications";
import { hasErrorCode } from "@/lib/endatix-api/shared/api-result";
import type { DiscardResult } from "@/lib/survey-features/draft-autosave/controller";
import { inTime } from "@/lib/utils/in-time";
import {
  designerForms,
  movedDraft,
  type DesignerOwner,
} from "../edit-draft/designer-access.server";
import { draftFailure } from "../edit-draft/draft-failure.server";
import { ANSWER_WITHIN_MS, NO_ANSWER } from "../edit-draft/time-limits";
import { BUSY, PUBLISHING, PUBLISHING_UNSEEN } from "./discard-refused";

async function discard(
  owner: DesignerOwner,
  reviewed: GuardedDiscard,
): Promise<DiscardResult> {
  const access = await designerForms(
    Permissions.Forms.Edit,
    "You don't have permission to edit this form.",
    owner,
    "discard its changes",
  );
  if (!("forms" in access)) {
    const { needsSignIn, message } = access;
    return { kind: needsSignIn ? "auth" : "error", message };
  }

  const { forms, isAllowed } = access;
  const reply = await forms.drafts.discard(owner.formId, reviewed);
  if (reply.success) return { kind: "saved", head: reply.data };
  if (hasErrorCode(reply, "publication_in_progress")) {
    const canFollow = await isAllowed(Permissions.Forms.Publish);
    return {
      kind: "error",
      message: canFollow ? PUBLISHING : PUBLISHING_UNSEEN,
    };
  }
  // Other 503s leave open whether the changes are gone.
  if (publicationUnavailable(reply)?.code === "draft_busy")
    return { kind: "error", message: BUSY };
  const head = await movedDraft(forms, owner.formId, reply);
  return head ? { kind: "stale", head } : draftFailure(reply, "discard");
}

/** Resets the draft to the live version the author was shown. `stale`: the draft or that version has moved. */
export async function discardDraftAction(
  owner: DesignerOwner,
  reviewed: GuardedDiscard,
): Promise<DiscardResult> {
  return inTime<DiscardResult>(
    discard(owner, reviewed),
    ANSWER_WITHIN_MS,
    NO_ANSWER,
  );
}
