import { formAnalyticsFlag, personalizationFlag } from "@/lib/feature-flags";
import type { FormWorkspaceFlags } from "./form-workspace-sections";
import { formPublishFlag } from "@/lib/feature-flags/form-publish.server";

export async function getFormWorkspaceFlags(): Promise<FormWorkspaceFlags> {
  const [analytics, audience] = await Promise.all([
    formAnalyticsFlag(),
    personalizationFlag(),
  ]);
  return { analytics, audience };
}

export async function getFormsListFlags(): Promise<FormWorkspaceFlags> {
  const [sections, publication] = await Promise.all([getFormWorkspaceFlags(), formPublishFlag()]);
  return { ...sections, publication };
}
