import "server-only";

import { Permissions } from "@/features/auth/authorization";
import type { FormPublication } from "@/lib/endatix-api/forms/publication-types";
import {
  designerForms,
  type DesignerOwner,
} from "../edit-draft/designer-access.server";

/** The form's unfinished publication, if one is known: publishing works without it, so a failed read says nothing. */
export async function findRunningPublication(
  owner: DesignerOwner,
): Promise<FormPublication | null> {
  const access = await designerForms(
    Permissions.Forms.Publish,
    "You don't have permission to publish this form.",
    owner,
  );
  if (!("forms" in access)) return null;
  const running = await access.forms.publications.running(owner.formId);
  return running.success ? running.data : null;
}
