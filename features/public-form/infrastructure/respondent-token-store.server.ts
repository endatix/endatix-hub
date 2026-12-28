import "server-only";

import { cookies } from "next/headers";
import { ANONYMOUS, respondentKey } from "../application/respondent-key.server";
import { FormTokenCookieStore } from "./cookie-store";

/** Enough to tell the people of one browser apart, and the cookie stays small. */
const PERSON_LENGTH = 8;

/** Call at sign-out: this browser's open pages can't go on with the person's responses until they sign in again. */
export async function signOutRespondent(): Promise<void> {
  new FormTokenCookieStore(await cookies()).signOut();
}

/**
 * The form's token cookie, as the person who sent the request may use it.
 * @param formId - The form.
 * @param shownId - The ID of the response that the page already shows, when it names one.
 */
export async function respondentTokenStore(
  formId: string,
  shownId?: string,
): Promise<FormTokenCookieStore> {
  const [cookieStore, key] = await Promise.all([
    cookies(),
    respondentKey(formId),
  ]);
  // A session without a user ID has no key either: it saves like a visitor.
  const person = key === ANONYMOUS ? undefined : key;
  return new FormTokenCookieStore(cookieStore, undefined, {
    person: person?.slice(0, PERSON_LENGTH),
    shownId,
  });
}
