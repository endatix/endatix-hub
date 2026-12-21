import "server-only";

import { auth } from "@/auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import { termsAcceptanceEnabled } from "@/lib/feature-flags/flags";
import { Result, type ResultType } from "@/lib/result";

export const TERMS_DISABLED_MESSAGE =
  "Terms acceptance is not enabled for this environment.";

/**
 * Legal server gate: Hub access (a miss redirects), then both flags. The flag
 * off is a `Result` error: a page answers not found, an action shows it.
 */
export async function requireLegalApi(): Promise<ResultType<EndatixApi>> {
  const session = await auth();
  const { requireAllPermissions } = await authorization(session);
  await requireAllPermissions([Permissions.Access.Hub]);
  if (!(await termsAcceptanceEnabled()))
    return Result.error(TERMS_DISABLED_MESSAGE);
  return Result.success(new EndatixApi(session?.accessToken));
}
