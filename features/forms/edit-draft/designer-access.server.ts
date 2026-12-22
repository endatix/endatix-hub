import "server-only";

import { auth } from "@/auth";
import {
  authorization,
  isAuthenticationRequired,
  isInvalidTokenError,
  Permissions,
  type Permission,
} from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";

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
