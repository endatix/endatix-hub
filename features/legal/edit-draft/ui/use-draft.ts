import { useEffect, useState, useSyncExternalStore } from "react";
import type {
  LegalDocumentDetail,
  LegalDocumentKind,
} from "@/lib/endatix-api/legal/types";
import { Result } from "@/lib/result";
import {
  draftFor,
  type SaveDraft,
} from "../draft-autosave";
import { saveLegalDraftAction } from "../save-draft.action";

const saveThroughAction =
  (kind: LegalDocumentKind): SaveDraft =>
  async (markdown, version) => {
    const result = await saveLegalDraftAction(kind, markdown, version);
    return Result.isError(result)
      ? { status: "failed", message: result.message }
      : result.value;
  };

/** The document's draft owner, for this page. */
export function useDraft(document: LegalDocumentDetail) {
  const [draft] = useState(() =>
    draftFor(document, saveThroughAction(document.kind)),
  );
  const state = useSyncExternalStore(
    draft.subscribe,
    draft.snapshot,
    draft.snapshot,
  );

  useEffect(() => {
    draft.observe(document);
  }, [draft, document]);

  // Leaving the page saves what waits.
  useEffect(() => () => draft.flush(), [draft]);

  return { draft, state };
}
