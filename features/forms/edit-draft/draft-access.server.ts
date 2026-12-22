import "server-only";

import { auth } from "@/auth";
import {
  authorization,
  isAuthenticationRequired,
  isInvalidTokenError,
  Permissions,
} from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import { formPublishFlag } from "@/lib/feature-flags/form-publish";
import type { WriteResult } from "@/lib/survey-features/draft-autosave/controller";

type Drafts = EndatixApi["forms"]["drafts"];
type Access = Awaited<ReturnType<typeof authorization>>;
export type Denied = Extract<WriteResult, { message: string }>;

const SIGNED_OUT: Denied = {
  kind: "auth",
  message: "Sign in to the account that opened this form.",
};
const AUTOSAVE_OFF: Denied = {
  kind: "error",
  message:
    "Autosave was turned off. Download your changes, then reload the designer.",
};

/** The owner of a device queue: one tenant, one user, one form. */
export function editorScope(
  actor: { tenantId: string; userId: string },
  formId: string,
): string {
  return JSON.stringify([actor.tenantId, actor.userId, formId]);
}

async function deniedAccess(
  access: Access,
  formId: string,
  scope: string,
): Promise<Denied | undefined> {
  const granted = await access.checkAllPermissions([
    Permissions.Access.Hub,
    Permissions.Forms.Edit,
  ]);
  if (!granted.success) {
    if (isAuthenticationRequired(granted) || isInvalidTokenError(granted))
      return SIGNED_OUT;
    return { kind: "error", message: granted.error.message };
  }
  const actor = await access.getAuthorizationData();
  const sameEditor = actor.success && editorScope(actor.data, formId) === scope;
  return sameEditor ? undefined : SIGNED_OUT;
}

/**
 * The draft routes for the editor who opened the form. It answers instead of redirecting, so an
 * open designer keeps its edits when the session ended, the account changed or autosave was turned off.
 */
export async function editorDrafts(
  formId: string,
  scope: string,
): Promise<{ drafts: Drafts } | Denied> {
  const session = await auth();
  if (!session?.accessToken || session.error) return SIGNED_OUT;
  const denied = await deniedAccess(
    await authorization(session),
    formId,
    scope,
  );
  if (denied) return denied;
  if (!(await formPublishFlag())) return AUTOSAVE_OFF;
  return { drafts: new EndatixApi(session.accessToken).forms.drafts };
}
