"use server";

import { auth } from "@/auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import { Result, type ResultType } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";

const FAILED = "Could not record what you have seen.";

/** Records the newest edition the signed-in person has seen. The API ignores a lower one. */
export async function recordSeenEditionAction(
  edition: number,
): Promise<ResultType<void>> {
  if (!Number.isInteger(edition) || edition < 0) return Result.error(FAILED);
  const session = await auth();
  const { requireAllPermissions } = await authorization(session);
  await requireAllPermissions([Permissions.Access.Hub]);
  return toResult(
    await new EndatixApi(session?.accessToken).myAccount.updateHubGuide({
      seenEdition: edition,
    }),
    {
      fallbackMessage: FAILED,
      logMessage: "Recording the seen edition failed.",
      loggerName: "hub-guide.seen-edition",
    },
  );
}
