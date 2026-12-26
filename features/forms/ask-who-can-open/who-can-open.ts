import type { Route } from "next";
import { withBasePath } from "@/lib/hosting";
import type { Form } from "@/types";

/** Who can open a form, as it is set now. */
export type WhoCanOpen = {
  access: Pick<Form, "isEnabled" | "isPublic"> & { limitOnePerUser: boolean };
  /** Absent for someone who may not edit the form. */
  settingsHref?: Route;
};

/** What the author can choose. The limit is for signed-in people only, and permanent. */
export type AccessChoice =
  | { isPublic: true }
  | { isPublic: false; limitOnePerUser?: true };

export type SaveAccessReply =
  | { kind: "saved" }
  /** The same choice would be refused again. `peopleWithSeveral` already responded more than once. */
  | { kind: "refused"; message: string; peopleWithSeveral?: number }
  /** It may have arrived; sending the same choice again is safe. */
  | { kind: "unreachable" };

const READ_WAIT_MS = 5_000;

/** `null` when it could not be read. */
export async function fetchWhoCanOpen(
  formId: string,
): Promise<WhoCanOpen | null> {
  try {
    const response = await fetch(
      withBasePath(`/api/hub/v0/forms/${formId}/who-can-open`),
      { signal: AbortSignal.timeout(READ_WAIT_MS) },
    );
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}
