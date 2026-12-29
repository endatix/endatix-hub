"use client";

import { useCallback, useEffect } from "react";
import { withBasePath } from "@/lib/hosting";
import { inTime } from "@/lib/utils/in-time";
import { useReadOnFocus } from "@/lib/survey-features/draft-autosave/use-read-on-focus";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import type { DraftEditor } from "../edit-draft/draft-editor";
import { ownerHeaders } from "../edit-draft/owner-headers";

const EVERY_MS = 20_000;
/** A check that never answers must not stop the ones after it. */
const ANSWERED_WITHIN_MS = 15_000;

/**
 * Reads who edits the draft: at once, because the browser's Back shows a page as it was first read, then
 * on return to the tab and every 20 s while it is visible. Without `owner` nothing is read;
 * it must be stable.
 */
export function useDraftEditor(
  owner: DesignerOwner | null,
  receive: (editor: DraftEditor) => void,
) {
  const scope = owner?.scope ?? null;
  const read = useCallback(async (): Promise<DraftEditor | null> => {
    if (!owner) return null;
    const answer = fetch(
      withBasePath(`/api/hub/v0/forms/${owner.formId}/draft-editor`),
      { headers: ownerHeaders(owner) },
    ).then((response) => (response.ok ? response.json() : null));
    return inTime(answer, ANSWERED_WITHIN_MS, null);
  }, [owner]);
  const check = useReadOnFocus(scope, read, (editor) => {
    if (editor) receive(editor);
  });
  useEffect(() => {
    if (!scope) return;
    void check();
    const timer = setInterval(() => void check(), EVERY_MS);
    return () => clearInterval(timer);
  }, [scope, check]);
}
