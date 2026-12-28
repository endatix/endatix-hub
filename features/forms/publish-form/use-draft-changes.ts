"use client";

import { useCallback, useEffect, useState } from "react";
import {
  sameObservation,
  type DraftObservation,
} from "@/lib/endatix-api/forms/draft-observation";
import { withBasePath } from "@/lib/hosting";
import { Result } from "@/lib/result";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { ownerHeaders } from "../edit-draft/owner-headers";
import type { ChangesReply, ChangesView, ChangesViews } from "./changes-reply";

const UNREADABLE = "Could not load the changes.";

type Changes<TView extends ChangesView> =
  | { step: "loading" }
  | { step: "failed"; message: string }
  /** `isOther`: they are of another saved draft than the one asked about. */
  | { step: "ready"; changes: ChangesViews[TView]; isOther: boolean };

async function readChanges<TView extends ChangesView>(
  owner: DesignerOwner,
  view: TView,
  signal: AbortSignal,
): Promise<Result<ChangesReply<TView>>> {
  try {
    const response = await fetch(
      withBasePath(
        `/api/hub/v0/forms/${owner.formId}/draft-changes?view=${view}`,
      ),
      { headers: ownerHeaders(owner), signal },
    );
    const body = await response.json();
    return response.ok
      ? Result.success(body)
      : Result.error(body.detail ?? UNREADABLE);
  } catch {
    return Result.error(UNREADABLE);
  }
}

/** The changes of one saved draft. A save can land between the question and the answer, so it reads twice at most. */
async function changesOf<TView extends ChangesView>(
  draft: DraftObservation,
  readOnce: () => Promise<Result<ChangesReply<TView>>>,
): Promise<Changes<TView>> {
  let read = await readOnce();
  const isOther = () =>
    !Result.isError(read) && !sameObservation(read.value.draft, draft);
  if (isOther()) read = await readOnce();
  return Result.isError(read)
    ? { step: "failed", message: read.message }
    : { step: "ready", changes: read.value.changes, isOther: isOther() };
}

/** What publishing this saved draft would change. `owner` must be stable. Mount it again for another draft. */
export function useDraftChanges<TView extends ChangesView>(
  owner: DesignerOwner,
  view: TView,
  { version, baselineToken }: DraftObservation,
) {
  const [state, setState] = useState<Changes<TView>>({ step: "loading" });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    const reading = new AbortController();
    const { signal } = reading;
    void changesOf({ version, baselineToken }, () =>
      readChanges(owner, view, signal),
    ).then((changes) => {
      if (!signal.aborted) setState(changes);
    });
    return () => reading.abort();
  }, [owner, view, version, baselineToken, tries]);

  const readAgain = useCallback(() => {
    setState({ step: "loading" });
    setTries((count) => count + 1);
  }, []);
  return { state, readAgain };
}
