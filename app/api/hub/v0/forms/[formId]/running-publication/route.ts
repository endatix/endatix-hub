import { NextResponse, type NextRequest } from "next/server";
import { findRunningPublication } from "@/features/forms/publish-form/running-publication.server";

type RouteParams = { params: Promise<{ formId: string }> };

/**
 * GET: the form's unfinished publication, or `null`. A route and not a server action: a tab runs its actions
 * one at a time, and this read must not hold up a save or a publish.
 */
export async function GET(_request: NextRequest, { params }: RouteParams) {
  const { formId } = await params;
  const running = await findRunningPublication(formId);
  return NextResponse.json(running, {
    headers: { "Cache-Control": "no-store" },
  });
}
