import { readWhoCanOpen } from "@/features/forms/ask-who-can-open/who-can-open.server";
import { withOwner } from "@/features/forms/edit-draft/with-owner.server";
import { toApiResponse } from "@/lib/utils/route-handlers";

/**
 * GET: who can open the form, or why that cannot be read. A route and not a server action: a tab runs
 * its actions one at a time, and this read must not wait for a save.
 */
export const GET = withOwner(async (_request, owner) => {
  const response = toApiResponse(await readWhoCanOpen(owner));
  response.headers.set("Cache-Control", "no-store");
  return response;
});
