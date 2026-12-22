"use server";

import { authorization } from "@/features/auth/authorization";
import { formPublishFlag } from "@/lib/feature-flags/form-publish";
import { Result } from "@/lib/result";
import { updateFormDefinition } from "@/services/api";
import { revalidatePath } from "next/cache";

const AUTOSAVE_ON =
  "The designer now saves to a draft. Download your changes from the JSON Editor tab, then reload.";

export type UpdateFormDefinitionJsonResult = Result<string>;

export async function updateFormDefinitionJsonAction(
  formId: string,
  isDraft: boolean,
  formJson: object | null,
): Promise<UpdateFormDefinitionJsonResult | never> {
  const { requireHubAccess } = await authorization();
  await requireHubAccess();
  // A designer opened before autosave was turned on would still write the live form.
  if (await formPublishFlag()) return Result.error(AUTOSAVE_ON);

  try {
    await updateFormDefinition(formId, isDraft, JSON.stringify(formJson));
    revalidatePath(`/(main)/forms/${formId}/design`);
    return Result.success(formId);
  } catch (error) {
    console.error("Failed to update form definition", error);
    return Result.error("Failed to update form definition");
  }
}
