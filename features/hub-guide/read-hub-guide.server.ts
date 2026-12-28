import "server-only";

import type { Session } from "next-auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import type { HubGuide } from "./types";

/**
 * The signed-in person's guide. Null when this session has none: a platform administrator in
 * another organization, an older API, or a failed read. The Hub then opens and records nothing.
 */
export async function readHubGuide(
  session: Session | null,
): Promise<HubGuide | null> {
  if (!session?.accessToken) return null;
  const { checkPermission } = await authorization(session);
  const [guide, canEdit] = await Promise.all([
    new EndatixApi(session.accessToken).myAccount.getHubGuide(),
    checkPermission(Permissions.Forms.Edit),
  ]);
  if (!guide.success || !guide.data) return null;
  return {
    seenEdition: guide.data.seenEdition,
    canEditForms: canEdit.success,
  };
}
