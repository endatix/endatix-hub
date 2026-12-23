import "server-only";

import { auth } from "@/auth";
import {
  authorization,
  isAuthenticationRequired,
  isInvalidTokenError,
  isServerError,
  Permissions,
  type Permission,
} from "@/features/auth/authorization";
import { EndatixApi, type ApiResult } from "@/lib/endatix-api";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { staleDraft } from "@/lib/endatix-api/forms/drafts";
import { isPreconditionFailed } from "@/lib/endatix-api/shared/api-result";

type Access = Awaited<ReturnType<typeof authorization>>;

/** `needsSignIn`: the same request can succeed once the author has signed in again. */
export type Refused = {
  kind: "failed";
  message: string;
  needsSignIn?: true;
  /** The permission could not be checked, so the same request can succeed later. */
  isOutage?: true;
};

const SIGNED_OUT: Refused = {
  kind: "failed",
  needsSignIn: true,
  message:
    "You are signed out. Your changes are still here: sign in from another tab, then come back here.",
};
const OTHER_ACCOUNT: Refused = {
  kind: "failed",
  needsSignIn: true,
  message:
    "You are signed in to another account. Sign in to the one that opened this form to save your changes.",
};
const UNKNOWN_ACCOUNT: Refused = {
  kind: "failed",
  message: "Could not check your account. Try again.",
};

/** Who an open designer belongs to: one tenant, one user, one form. `undefined` when that cannot be read. */
export async function editorScope(
  { getAuthorizationData }: Pick<Access, "getAuthorizationData">,
  formId: string,
): Promise<string | undefined> {
  const actor = await getAuthorizationData();
  if (!actor.success) return undefined;
  return JSON.stringify([actor.data.tenantId, actor.data.userId, formId]);
}

/** The designer that asks: a tab can outlive the account that opened it. */
export type DesignerOwner = { formId: string; scope: string };

async function refusedOwner(
  access: Access,
  { formId, scope }: DesignerOwner,
): Promise<Refused | undefined> {
  const current = await editorScope(access, formId);
  if (current === undefined) return UNKNOWN_ACCOUNT;
  return current === scope ? undefined : OTHER_ACCOUNT;
}

type DesignerAccess = {
  forms: EndatixApi["forms"];
  /** Whether the author has another permission too. */
  isAllowed: (other: Permission) => Promise<boolean>;
};

/**
 * The form routes for an open designer. It answers instead of redirecting: a redirect would
 * throw away the canvas when the session ended.
 */
export async function designerForms(
  permission: Permission,
  refusal: string,
  owner?: DesignerOwner,
): Promise<DesignerAccess | Refused> {
  const session = await auth();
  if (!session?.accessToken || session.error) return SIGNED_OUT;
  const access = await authorization(session);
  const granted = await access.checkAllPermissions([
    Permissions.Access.Hub,
    permission,
  ]);
  if (!granted.success) {
    if (isServerError(granted)) return { ...UNKNOWN_ACCOUNT, isOutage: true };
    return isAuthenticationRequired(granted) || isInvalidTokenError(granted)
      ? SIGNED_OUT
      : { kind: "failed", message: refusal };
  }
  const refused = owner && (await refusedOwner(access, owner));
  if (refused) return refused;
  return {
    forms: new EndatixApi(session.accessToken).forms,
    isAllowed: async (other) => (await access.checkPermission(other)).success,
  };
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
