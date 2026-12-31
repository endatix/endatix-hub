import { withOwner } from "@/features/forms/edit-draft/with-owner.server";
import { readLiveForm } from "@/features/forms/view-status/read-live-form.server";
import { toApiResponse } from "@/lib/utils/route-handlers";

/**
 * GET: the form as respondents have it now. A route and not a server action: a tab runs its actions one at
 * a time, and a slow read must not hold up a save or a publish.
 */
export const GET = withOwner(async (_request, owner) => {
  const response = toApiResponse(await readLiveForm(owner));
  response.headers.set("Cache-Control", "no-store");
  return response;
});
