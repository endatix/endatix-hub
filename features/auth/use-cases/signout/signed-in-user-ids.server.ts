import "server-only";

import { auth } from "@/auth";
import { authorization } from "@/features/auth/authorization";

/**
 * The ids the signed-in person's data is stored under in this browser. The session names the person
 * as well, for when the API does not answer: with another sign-in provider that can be another id.
 */
export async function signedInUserIds(): Promise<string[]> {
  const session = await auth();
  if (!session) return [];
  const { getAuthorizationData } = await authorization(session);
  const actor = await getAuthorizationData();
  const ids = [actor.success && actor.data.userId, session.user?.id];
  return [...new Set(ids.filter((id) => !!id) as string[])];
}
