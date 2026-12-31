import "server-only";

import { requirePlatformAdmin } from "@/features/platform-admin/server";
import { EndatixApi } from "@/lib/endatix-api";
import type { LegalDocumentKind } from "@/lib/endatix-api/legal/types";
import { saasManagementFlag } from "@/lib/feature-flags/flags";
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
  if (!isLegalDocumentKind(kind) || !(await saasManagementFlag()))
    return Result.error(failureMessage);

  return Result.success({
    legal: new EndatixApi(session.accessToken).legal,
    userId: session.user?.id ?? "",
  });
}
