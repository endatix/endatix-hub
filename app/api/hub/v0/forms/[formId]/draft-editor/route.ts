import { NextResponse, type NextRequest } from "next/server";
import { readDraftEditor } from "@/features/forms/share-designer/draft-editor.server";

type RouteParams = { params: Promise<{ formId: string }> };

/**
 * GET: who saved the form's draft last, or `null`. A route and not a server action: a tab runs its actions
 * one at a time, and this repeated read must not hold up a save.
 */
export async function GET(_request: NextRequest, { params }: RouteParams) {
  const { formId } = await params;
  return NextResponse.json(await readDraftEditor(formId), {
    headers: { "Cache-Control": "no-store" },
  });
}
