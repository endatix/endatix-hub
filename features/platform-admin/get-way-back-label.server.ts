import "server-only";

import { readAssumeSession } from "@/features/platform-admin/assume-tenant/read-assume-session";
import { EndatixApi } from "@/lib/endatix-api";
import { tenantManagementFlag } from "@/lib/feature-flags/flags";
import { Result } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";

const BACK_TO_FORMS = "Back to forms";

/** The Admin menu's way back; none while a support session is open. */
export async function getWayBackLabel(
  accessToken: string,
): Promise<string | undefined> {
  if (readAssumeSession(accessToken)) {
    return undefined;
  }

  if (!(await tenantManagementFlag())) {
    return BACK_TO_FORMS;
  }

  const settings = toResult(
    await new EndatixApi(accessToken).tenant.getSettings(),
    {
      fallbackMessage: "Failed to load the organization name.",
      logMessage: "Failed to load the organization name.",
      loggerName: "platform-admin.way-back",
    },
  );
  const name = Result.isSuccess(settings) && settings.value.name?.trim();

  return name ? `Back to ${name}` : BACK_TO_FORMS;
}
