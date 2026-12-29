import "server-only";

import { auth } from "@/auth";
import {
  authorization,
  isAuthenticationRequired,
  isInvalidTokenError,
  isServerError,
  Permissions,
  type AuthorizationResult,
  type Permission,
} from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { staleDraft } from "@/lib/endatix-api/forms/drafts";
import {
  ApiResult,
  isPreconditionFailed,
} from "@/lib/endatix-api/shared/api-result";
import { RELOAD_PAGE } from "./owner-headers";

type Access = Awaited<ReturnType<typeof authorization>>;

/** `needsSignIn`: the same request can succeed once the author has signed in again. */
export type Refused = {
  kind: "failed";
  message: string;
  needsSignIn?: true;
  /** The account or the permission could not be checked, so the same request can succeed later. */
  isOutage?: true;
};

/** The same refusal as the answer of a web route. */
export const refusedAccess = ({
  message,
  needsSignIn,
}: Refused): ApiResult<never> =>
  needsSignIn
    ? ApiResult.authError(message)
    : ApiResult.forbiddenError(message);

const SIGNED_OUT: Refused = {
  kind: "failed",
  needsSignIn: true,
  message:
    "You are signed out. Your changes are still here: sign in from another tab, then come back here.",
};
const otherAccount = (purpose: string): Refused => ({
  kind: "failed",
  needsSignIn: true,
  message: `You are signed in to another account. Sign in to the one that opened this form to ${purpose}.`,
});
const UNKNOWN_ACCOUNT: Refused = {
  kind: "failed",
  isOutage: true,
  message: "Could not check your account. Try again.",
};

const scopeOf = (
  { tenantId, userId }: { tenantId: string; userId: string },
  formId: string,
) => JSON.stringify([tenantId, userId, formId]);

const hasNoSession = (result: AuthorizationResult<unknown>) =>
  isAuthenticationRequired(result) || isInvalidTokenError(result);

/** Who an open designer belongs to: one tenant, one user, one form. `undefined` when that cannot be read. */
export async function editorScope(
  { getAuthorizationData }: Pick<Access, "getAuthorizationData">,
  formId: string,
): Promise<string | undefined> {
  const actor = await getAuthorizationData();
  return actor.success ? scopeOf(actor.data, formId) : undefined;
}

/** The ID that a draft names this person by, if they have a local account. */
export async function localUserId({
  getAuthorizationData,
}: Pick<Access, "getAuthorizationData">): Promise<string | undefined> {
  const actor = await getAuthorizationData();
  return actor.success ? (actor.data.localUserId ?? undefined) : undefined;
}

/** The designer that asks: a tab can outlive the account that opened it. */
export type DesignerOwner = { formId: string; scope: string };

async function refusedOwner(
  { getAuthorizationData }: Access,
  { formId, scope }: DesignerOwner,
  purpose: string,
): Promise<Refused | undefined> {
  const actor = await getAuthorizationData();
  if (!actor.success) return hasNoSession(actor) ? SIGNED_OUT : UNKNOWN_ACCOUNT;
  return scopeOf(actor.data, formId) === scope
    ? undefined
    : otherAccount(purpose);
}

type DesignerAccess = {
  forms: EndatixApi["forms"];
  /** Whether the author has another permission too. */
  isAllowed: (other: Permission) => Promise<boolean>;
};

/**
 * The form routes for an open designer. It answers instead of redirecting: a redirect would
 * throw away the canvas when the session ended. `purpose` ends "Sign in to the one that opened this form to".
 */
export async function designerForms(
  permission: Permission,
  refusal: string,
  owner: DesignerOwner,
  purpose = "save your changes",
): Promise<DesignerAccess | Refused> {
  if (!owner.scope) return { kind: "failed", message: RELOAD_PAGE };
  const session = await auth();
  if (!session?.accessToken || session.error) return SIGNED_OUT;
  const access = await authorization(session);
  // Before the permission: another account may lack it, and has to hear that the account changed.
  const refused = await refusedOwner(access, owner, purpose);
  if (refused) return refused;
  const granted = await access.checkAllPermissions([
    Permissions.Access.Hub,
    permission,
  ]);
  if (!granted.success) {
    if (isServerError(granted)) return UNKNOWN_ACCOUNT;
    return hasNoSession(granted)
      ? SIGNED_OUT
      : { kind: "failed", message: refusal };
  }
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
