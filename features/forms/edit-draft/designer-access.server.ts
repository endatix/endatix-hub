import "server-only";

import { auth } from "@/auth";
import {
  authorization,
  isAuthenticationRequired,
  isInvalidTokenError,
  Permissions,
  type Permission,
} from "@/features/auth/authorization";
import { EndatixApi, type ApiResult } from "@/lib/endatix-api";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { staleDraft } from "@/lib/endatix-api/forms/drafts";
import { isPreconditionFailed } from "@/lib/endatix-api/shared/api-result";

export type Refused = { kind: "failed"; message: string };

const SIGNED_OUT: Refused = {
  kind: "failed",
  message:
    "You are signed out. Your changes are still here: sign in from another tab, then try again.",
};

/**
 * The form routes for an open designer. It answers instead of redirecting: a redirect would
 * throw away the canvas when the session ended.
 */
export async function designerForms(
  permission: Permission,
  refusal: string,
): Promise<{ forms: EndatixApi["forms"] } | Refused> {
  const session = await auth();
  if (!session?.accessToken || session.error) return SIGNED_OUT;
  const { checkAllPermissions } = await authorization(session);
  const granted = await checkAllPermissions([
    Permissions.Access.Hub,
    permission,
  ]);
  if (granted.success)
    return { forms: new EndatixApi(session.accessToken).forms };
  if (isAuthenticationRequired(granted) || isInvalidTokenError(granted))
    return SIGNED_OUT;
  return { kind: "failed", message: refusal };
}

/** The draft that made the API refuse a stale version, read again when the refusal does not carry it. */
export async function movedDraft(
  forms: EndatixApi["forms"],
  formId: string,
  reply: ApiResult<unknown>,
): Promise<FormDraft | undefined> {
  if (!isPreconditionFailed(reply)) return undefined;
  const carried = staleDraft(reply);
  if (carried) return carried;
  const read = await forms.drafts.get(formId);
  return read.success ? read.data : undefined;
}
