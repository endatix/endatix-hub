import { NextResponse, type NextRequest } from "next/server";
import {
  isChangesView,
  readChanges,
} from "@/features/forms/publish-form/read-changes.server";
import { apiResponses } from "@/lib/utils/route-handlers";

type RouteParams = { params: Promise<{ formId: string }> };

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * GET: what publishing the saved draft would change, `?view=list` or `?view=json`. A route and not a server
 * action: a tab runs its actions one at a time, and a slow comparison must not hold up a save or a publish.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const view = request.nextUrl.searchParams.get("view");
  if (!isChangesView(view))
    return apiResponses.badRequest({ detail: "Unknown view." });
  const { formId } = await params;
  const reply = await readChanges(formId, view);
  return NextResponse.json(reply, {
    status: "status" in reply ? reply.status : 200,
    headers: NO_STORE,
  });
}
