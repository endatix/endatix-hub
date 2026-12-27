"use client";

import { TEXT_DIFF_FRAME, TextHunks } from "@/components/text-diff/text-hunks";
import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { DesignerOwner } from "../../edit-draft/designer-access.server";
import { useDraftChanges } from "../use-draft-changes";
import { ChangesNotLoaded, OtherDraftNote } from "./changes-notes";

/** The same changes as lines of JSON, for a reader who wants every detail. */
export function JsonChangeLines({
  owner,
  draft,
}: Readonly<{ owner: DesignerOwner; draft: DraftObservation }>) {
  const { state, readAgain } = useDraftChanges(owner, "json", draft);
  if (state.step === "loading") return <output>Loading the JSON…</output>;
  if (state.step === "failed")
    return <ChangesNotLoaded message={state.message} onReadAgain={readAgain} />;
  const { changes, isOther } = state;
  if (!changes)
    return (
      <p>The JSON is too long, or too much changed, to compare it by line.</p>
    );
  return (
    <>
      {isOther && <OtherDraftNote />}
      <section aria-label="JSON changes" className={TEXT_DIFF_FRAME}>
        <TextHunks hunks={changes.hunks} />
      </section>
      {changes.isCut && <p>Only the first part of the changes is shown.</p>}
    </>
  );
}
