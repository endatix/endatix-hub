import "server-only";

import { auth } from "@/auth";
import { authorization } from "@/features/auth/authorization";

export type SignedInUser = {
  /** The ids the person's data is stored under in this browser. */
  userIds: string[];
  /** `false` when only the session names them: with another sign-in provider that can be another id. */
  isConfirmed: boolean;
};

export async function signedInUser(): Promise<SignedInUser> {
  const session = await auth();
  if (!session) return { userIds: [], isConfirmed: true };
  const { getAuthorizationData } = await authorization(session);
  const actor = await getAuthorizationData();
  const ids = [actor.success && actor.data.userId, session.user?.id];
  const userIds = [...new Set(ids.filter((id) => !!id) as string[])];
  return { userIds, isConfirmed: actor.success };
}
