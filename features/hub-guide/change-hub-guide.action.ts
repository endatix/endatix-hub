"use server";

import { auth } from "@/auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import { Result, type ResultType } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";

const FAILED = "Could not save this change.";

interface HubGuideChange {
  /** The newest edition the person has seen. The API ignores a lower one. */
  seenEdition?: number;
  checklistDismissed?: boolean;
}

/** Changes what the Hub remembers about the signed-in person. What is left out stays as it is. */
export async function changeHubGuideAction({
  seenEdition,
  checklistDismissed,
}: HubGuideChange): Promise<ResultType<void>> {
  if (!isEdition(seenEdition) || !isFlag(checklistDismissed))
    return Result.error(FAILED);
  const session = await auth();
  // Runs in the background, so a miss must not send the person to another page.
  const { checkPermission } = await authorization(session);
  if (!(await checkPermission(Permissions.Access.Hub)).success)
    return Result.error(FAILED);
  return toResult(
    await new EndatixApi(session?.accessToken).myAccount.updateHubGuide({
      seenEdition,
      checklistDismissed,
    }),
    {
      fallbackMessage: FAILED,
      logMessage: "Changing the hub guide failed.",
      loggerName: "hub-guide.change",
    },
  );
}

// The browser sends these, so their types are only a promise.
const isEdition = (value: unknown) =>
  value === undefined || (Number.isInteger(value) && Number(value) >= 0);
const isFlag = (value: unknown) =>
  value === undefined || typeof value === "boolean";
