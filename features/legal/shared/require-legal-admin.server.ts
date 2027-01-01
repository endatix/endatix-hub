import "server-only";

import { authorization } from "@/features/auth/authorization";
import { AuthorizationResult } from "@/features/auth/authorization/domain/authorization-result";
import { requirePlatformAdmin } from "@/features/platform-admin/server";
import { EndatixApi } from "@/lib/endatix-api";
import type { LegalDocumentKind } from "@/lib/endatix-api/legal/types";
import { termsAcceptanceEnabled } from "@/lib/feature-flags/flags";
import { Result, type ResultType } from "@/lib/result";
import { isLegalDocumentKind } from "./legal-document-kind";

export interface LegalAdmin {
  legal: EndatixApi["legal"];
  userId: string;
}

/**
 * The gate of an admin's legal action: platform admin (a miss redirects), then the flag and a kind that is
 * safe in an API path.
 */
export async function requireLegalAdmin(
  kind: LegalDocumentKind,
  failureMessage: string,
): Promise<ResultType<LegalAdmin>> {
  const session = await requirePlatformAdmin();
  if (!isLegalDocumentKind(kind) || !(await termsAcceptanceEnabled()))
    return Result.error(failureMessage);

  // The API names a publisher by its Endatix id. With Google or Keycloak the session holds theirs.
  const { getAuthorizationData } = await authorization(session);
  const actor = await getAuthorizationData();

  return Result.success({
    legal: new EndatixApi(session.accessToken).legal,
    userId: (AuthorizationResult.isSuccess(actor) && actor.data.userId) || "",
  });
}
