import { withOwner } from "@/features/forms/edit-draft/with-owner.server";
import {
  isChangesView,
  readChanges,
} from "@/features/forms/publish-form/read-changes.server";
import { apiResponses, toApiResponse } from "@/lib/utils/route-handlers";

/**
 * GET: what publishing the saved draft would change, `?view=list` or `?view=json`. A route and not a server
 * action: a tab runs its actions one at a time, and a slow comparison must not hold up a save or a publish.
 */
export const GET = withOwner(async (request, owner) => {
  const view = request.nextUrl.searchParams.get("view");
  if (!isChangesView(view))
    return apiResponses.badRequest({ detail: "Unknown view." });
  const response = toApiResponse(await readChanges(owner, view));
  response.headers.set("Cache-Control", "no-store");
  return response;
});
