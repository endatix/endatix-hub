import { NextResponse, type NextRequest } from "next/server";
import {
  isChangesView,
  readChanges,
} from "@/features/forms/publish-form/read-changes.server";
import { Result } from "@/lib/result";

type RouteParams = { params: Promise<{ formId: string }> };

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

/**
 * GET: what publishing the saved draft would change, `?view=list` or `?view=json`. A route and not a server
 * action: a tab runs its actions one at a time, and a slow comparison must not hold up a save or a publish.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const view = request.nextUrl.searchParams.get("view");
  if (!isChangesView(view))
    return NextResponse.json({ message: "Unknown view." }, { status: 400 });
  const { formId } = await params;
  const read = await readChanges(formId, view);
  // The page shows the message; which refusal it was changes nothing there.
  return Result.isError(read)
    ? NextResponse.json({ message: read.message }, { status: 502, ...NO_STORE })
    : NextResponse.json(read.value, NO_STORE);
}
