"use server";

import { auth } from "@/auth";
import { authorization } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import type { FormCheckReport } from "@/lib/endatix-api/forms/draft-types";
import { Result } from "@/lib/result";
import { mapToResult } from "@/lib/result/map-api-result-to-result";

/** The server's draft-stage checks on the form's saved draft. Saves and publishes nothing. */
export async function checkDraftAction(
  formId: string,
): Promise<Result<FormCheckReport>> {
  const session = await auth();
  const { requireHubAccess } = await authorization(session);
  await requireHubAccess();

  const api = new EndatixApi(session?.accessToken);
  const report = await api.forms.drafts.checks(formId);
  if (!report.success) {
    return mapToResult(report, {
      fallbackMessage: "Could not check the draft",
      logMessage: "Failed to check the form draft",
      loggerName: "forms",
    });
  }
  return Result.success(report.data);
}
