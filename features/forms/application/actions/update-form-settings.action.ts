"use server";

import { auth } from "@/auth";
import { authorization } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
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
  const result = await api.forms.update(formId, {
    limitOnePerUser,
    submissionTokenExpiryHours,
    clearSubmissionTokenExpiryHours,
    metadata,
    folderId,
    clearFolderId,
  });

  if (!result.success) {
    console.error("Failed to update form settings", result.error);
    return Result.error(
      result.error.message || "Failed to update form settings",
    );
  }

  revalidatePath("/(main)/forms");
  revalidatePath(`/(main)/forms/${formId}`);
  return Result.success(formId);
}
