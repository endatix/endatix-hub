import "server-only";

import type { Session } from "next-auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import type { HubGuideStepResponse } from "@/lib/endatix-api/my-account/types";
import { FIRST_STEPS, type FirstStep, type HubGuide } from "./types";

/** Someone with none of these has no step to go back to. */
const STEP_PERMISSIONS = [
  Permissions.Forms.Create,
  Permissions.Forms.Publish,
  Permissions.Tenant.InviteUsers,
];

/**
 * The signed-in person's guide. Null when this session has none: a platform administrator in
 * another organization, an older API, or a failed read. The Hub then opens and records nothing.
 */
export async function readHubGuide(
  session: Session | null,
): Promise<HubGuide | null> {
  if (!session?.accessToken) return null;
  const { evaluatePermissions } = await authorization(session);
  const [guide, permissions] = await Promise.all([
    new EndatixApi(session.accessToken).myAccount.getHubGuide(),
    evaluatePermissions([Permissions.Forms.Edit, ...STEP_PERMISSIONS]),
  ]);
  if (!guide.success || !guide.data) return null;
  const { seenEdition, checklist } = guide.data;
  const may = permissions.success ? permissions.data : {};
  return {
    seenEdition,
    canEditForms: may[Permissions.Forms.Edit] === true,
    checklist: checklist ? toFirstSteps(checklist) : null,
    canGetStarted:
      checklist !== undefined && STEP_PERMISSIONS.some((name) => may[name]),
  };
}

/** Leaves out a step that only a newer Hub knows. */
function toFirstSteps(items: HubGuideStepResponse[]): FirstStep[] {
  return FIRST_STEPS.flatMap((step) => {
    const item = items.find((each) => each.step === step);
    if (!item) return [];
    return { step, done: item.done, formId: item.formId ?? undefined };
  });
}
