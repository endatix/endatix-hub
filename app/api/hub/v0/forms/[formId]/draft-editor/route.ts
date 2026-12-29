import { NextResponse } from "next/server";
import { withOwner } from "@/features/forms/edit-draft/with-owner.server";
import { readDraftEditor } from "@/features/forms/share-designer/draft-editor.server";

/**
 * GET: who saved the form's draft last, or `null`. A route and not a server action: a tab runs its actions
 * one at a time, and this repeated read must not hold up a save.
 */
export const GET = withOwner(async (_request, owner) =>
  NextResponse.json(await readDraftEditor(owner), {
    headers: { "Cache-Control": "no-store" },
  }),
);
