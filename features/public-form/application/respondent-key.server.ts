import "server-only";

import { createHash } from "node:crypto";
import { auth } from "@/auth";

/** The key of everybody who is not signed in. */
export const ANONYMOUS = "anonymous";

/**
 * Who opened the form, as a text that only tells one person from another: nobody can read an ID, a name or
 * an address in it, and it differs per form. `undefined` when somebody is signed in and nobody can say who.
 */
export async function respondentKey(
  formId: string,
): Promise<string | undefined> {
  const session = await auth();
  if (!session) return ANONYMOUS;
  const { provider, user } = session;
  if (!user?.id) return undefined;
  const person = JSON.stringify([formId, provider, user.id]);
  return createHash("sha256").update(person).digest("hex").slice(0, 32);
}
