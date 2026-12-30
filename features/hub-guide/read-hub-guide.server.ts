import "server-only";

import type { Session } from "next-auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import type { HubGuideStepResponse } from "@/lib/endatix-api/my-account/types";
import { FIRST_STEPS, type FirstStep, type HubGuideRead } from "./types";

/** What each step takes. Someone who may do none has no checklist to bring back. */
const STEP_PERMISSIONS = [
  [Permissions.Forms.Create],
  [Permissions.Forms.Publish],
  [Permissions.Submissions.CreateOnBehalf, Permissions.Forms.Test],
  [Permissions.Tenant.InviteUsers],
];

/**
 * The signed-in person's guide. Null when this session has none: a platform administrator in
 * another organization, or an older API. The Hub then opens and records nothing.
 */
export async function readHubGuide(
  session: Session | null,
): Promise<HubGuideRead> {
  if (!session?.accessToken) return null;
  const { evaluatePermissions } = await authorization(session);
  const [guide, permissions] = await Promise.all([
    new EndatixApi(session.accessToken).myAccount.getHubGuide(),
    evaluatePermissions([Permissions.Forms.Edit, ...STEP_PERMISSIONS.flat()]),
  ]);
  if (!guide.success)
    return guide.error.details?.statusCode === 404 ? null : undefined;
  if (!guide.data) return null;
  if (!permissions.success) return undefined;
  const { seenEdition, checklist } = guide.data;
  const may = permissions.data;
  return {
    seenEdition,
    canEditForms: may[Permissions.Forms.Edit] === true,
    checklist: checklist ? toFirstSteps(checklist) : null,
    canGetStarted:
      checklist !== undefined &&
      STEP_PERMISSIONS.some((names) => names.every((name) => may[name])),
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
