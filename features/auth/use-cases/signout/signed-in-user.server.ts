import "server-only";

import { auth } from "@/auth";
import { authorization } from "@/features/auth/authorization";
import { inTime } from "@/lib/utils/in-time";

/** An API that does not answer must not keep anyone from signing out. */
const ANSWERED_WITHIN_MS = 3_000;

export type SignedInUser = {
  /** The ids the person's data is stored under in this browser. */
  userIds: string[];
  /** `false` when only the session names them: with another sign-in provider that can be another id. */
  isConfirmed: boolean;
};

export async function signedInUser(): Promise<SignedInUser> {
  const session = await auth();
  if (!session) return { userIds: [], isConfirmed: true };
  const asking = authorization(session).then(({ getAuthorizationData }) =>
    getAuthorizationData(),
  );
  const actor = await inTime(asking, ANSWERED_WITHIN_MS, undefined);
  const ids = [actor?.success && actor.data.userId, session.user?.id];
  const userIds = [...new Set(ids.filter((id) => !!id) as string[])];
  return { userIds, isConfirmed: !!actor?.success };
}
