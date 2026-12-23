import { NextResponse, type NextRequest } from "next/server";
import { readWhoCanOpen } from "@/features/forms/ask-who-can-open/who-can-open.server";

type RouteParams = { params: Promise<{ formId: string }> };

/**
 * GET: who can open the form, or `null` when that cannot be read. A route and not a server action: a tab runs
 * its actions one at a time, and this read must not wait for a save.
 */
export async function GET(_request: NextRequest, { params }: RouteParams) {
  const { formId } = await params;
  return NextResponse.json(await readWhoCanOpen(formId), {
    headers: { "Cache-Control": "no-store" },
  });
}
