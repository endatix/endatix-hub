import "server-only";

import { Permissions } from "@/features/auth/authorization";
import { apiResponses } from "@/lib/utils/route-handlers";
import {
  designerForms,
  type DesignerOwner,
} from "../edit-draft/designer-access.server";

/** The publication routes for someone who may publish, else the answer that turns them away. */
export async function publicationsOf(owner: DesignerOwner) {
  const access = await designerForms(
    Permissions.Forms.Publish,
    "You don't have permission to publish this form.",
    owner,
    "check it",
  );
  if ("forms" in access) return { publications: access.forms.publications };
  const { message: detail, needsSignIn } = access;
  return {
    refusal: needsSignIn
      ? apiResponses.unauthorized({ detail })
      : apiResponses.forbidden({ detail }),
  };
}
