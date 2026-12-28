import { NextResponse } from "next/server";
import { withOwner } from "@/features/forms/edit-draft/with-owner.server";
import { findRunningPublication } from "@/features/forms/publish-form/running-publication.server";

/**
 * GET: the form's unfinished publication, or `null`. A route and not a server action: a tab runs its actions
 * one at a time, and this read must not hold up a save or a publish.
 */
export const GET = withOwner(async (_request, owner) => {
  const running = await findRunningPublication(owner);
  return NextResponse.json(running, {
    headers: { "Cache-Control": "no-store" },
  });
});
