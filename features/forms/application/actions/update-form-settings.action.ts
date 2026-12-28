"use server";

import { auth } from "@/auth";
import { authorization } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";
import { revalidatePath } from "next/cache";

export type UpdateFormSettingsResult = Result<string>;

interface UpdateFormSettingsPayload {
  limitOnePerUser?: boolean;
  submissionTokenExpiryHours?: number | null;
  clearSubmissionTokenExpiryHours?: boolean;
  metadata?: string | null;
  folderId?: string | null;
  clearFolderId?: boolean;
}

export async function updateFormSettingsAction(
  formId: string,
  {
    limitOnePerUser,
    submissionTokenExpiryHours,
    clearSubmissionTokenExpiryHours,
    metadata,
    folderId,
    clearFolderId,
  }: UpdateFormSettingsPayload,
): Promise<UpdateFormSettingsResult | never> {
  const session = await auth();
  const { requireHubAccess } = await authorization(session);
  await requireHubAccess();

  const api = new EndatixApi(session?.accessToken);
  // Only these settings: closing or opening has its own action, which also asks for forms.publish.
  const updated = await api.forms.update(formId, {
    limitOnePerUser,
    submissionTokenExpiryHours,
    clearSubmissionTokenExpiryHours,
    metadata,
    folderId,
    clearFolderId,
  });
  const result = toResult(updated, {
    fallbackMessage: "Failed to update form settings",
    logMessage: "Failed to update form settings",
    loggerName: "forms.update-form-settings",
  });
  if (Result.isError(result)) return result;

  revalidatePath("/(main)/forms");
  revalidatePath(`/(main)/forms/${formId}`);
  return Result.success(formId);
}
