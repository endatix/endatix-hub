"use server";

import { auth } from "@/auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import type { FormCheckReport } from "@/lib/endatix-api/forms/draft-types";
import { toResult, type Result } from "@/lib/result";

/** The server's draft-stage checks on the form's saved draft. Saves and publishes nothing. */
export async function checkDraftAction(
  formId: string,
): Promise<Result<FormCheckReport>> {
  const session = await auth();
  const { requireAllPermissions } = await authorization(session);
  await requireAllPermissions([Permissions.Access.Hub, Permissions.Forms.Edit]);

  const api = new EndatixApi(session?.accessToken);
  return toResult(await api.forms.drafts.checks(formId), {
    fallbackMessage: "Could not check the draft.",
    logMessage: "Form draft check failed.",
    loggerName: "forms.draft-checks",
  });
}
