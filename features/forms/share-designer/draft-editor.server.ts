import "server-only";

import { Permissions } from "@/features/auth/authorization";
import {
  designerForms,
  type DesignerOwner,
} from "../edit-draft/designer-access.server";
import { lastEditor, type DraftEditor } from "../edit-draft/draft-editor";

/** Who saved the form's draft last. `null` when that cannot be read: the designer works without it. */
export async function readDraftEditor(
  owner: DesignerOwner,
): Promise<DraftEditor | null> {
  const access = await designerForms(
    Permissions.Forms.Edit,
    "You don't have permission to edit this form.",
    owner,
  );
  if (!("forms" in access)) return null;
  const draft = await access.forms.drafts.get(owner.formId);
  return draft.success ? lastEditor(draft.data, Date.now()) : null;
}
