import type { Route } from "next";
import { withBasePath } from "@/lib/hosting";
import type { Form } from "@/types";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { ownerHeaders } from "../edit-draft/owner-headers";

/** Who can open a form, as it is set now. */
export type WhoCanOpen = {
  access: Pick<Form, "isEnabled" | "isPublic" | "publishedAt"> & {
    limitOnePerUser: boolean;
  };
  /** Absent for someone who may not edit the form. */
  settingsHref?: Route;
};

export const LIMIT_IS_ON =
  "One response per person is on. It can't be turned off.";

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

/** What was read; without `now`, `refusal` says why when the server turned the author away. */
export type AccessRead = { now: WhoCanOpen | null; refusal?: string };

export async function fetchWhoCanOpen(
  owner: DesignerOwner,
): Promise<AccessRead> {
  try {
    const response = await fetch(
      withBasePath(`/api/hub/v0/forms/${owner.formId}/who-can-open`),
      {
        headers: ownerHeaders(owner),
        signal: AbortSignal.timeout(READ_WAIT_MS),
      },
    );
    if (response.ok) return { now: await response.json() };
    // Any other failure may pass, and says nothing to the author.
    const isRefused = response.status >= 400 && response.status < 500;
    const refusal = isRefused ? (await response.json()).detail : undefined;
    return { now: null, refusal };
  } catch {
    return { now: null };
  }
}
