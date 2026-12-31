import { useEffect, useState, useSyncExternalStore } from "react";
import type {
  LegalDocumentDetail,
  LegalDocumentKind,
} from "@/lib/endatix-api/legal/types";
import { Result } from "@/lib/result";
import {
  draftFor,
  type DraftAutosave,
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

/** The document's draft owner, bound to this page's life: retry when back online, save on leaving. */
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

  useDraftLifetime(draft);

  return { draft, state };
}

function useDraftLifetime(draft: DraftAutosave) {
  useEffect(() => {
    const retry = () => draft.retry();
    const warn = (event: BeforeUnloadEvent) => {
      if (draft.hasUnsavedText) event.preventDefault();
    };
    window.addEventListener("online", retry);
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("online", retry);
      window.removeEventListener("beforeunload", warn);
      draft.flush();
    };
  }, [draft]);
}
