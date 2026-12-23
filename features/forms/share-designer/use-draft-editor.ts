"use client";

import { useCallback, useEffect } from "react";
import { withBasePath } from "@/lib/hosting";
import { useReadOnFocus } from "@/lib/survey-features/draft-autosave/use-read-on-focus";
import type { DraftEditor } from "../edit-draft/draft-editor";

const EVERY_MS = 20_000;

/**
 * Reads who edits the draft: at once, because the browser's Back shows a page as it was first read, then
 * on return to the tab and every 20 s while it is visible. Without `scope` nothing is read.
 */
export function useDraftEditor(
  formId: string,
  scope: string | null,
  receive: (editor: DraftEditor) => void,
) {
  const read = useCallback(async (): Promise<DraftEditor | null> => {
    const response = await fetch(
      withBasePath(`/api/hub/v0/forms/${formId}/draft-editor`),
    );
    return response.ok ? response.json() : null;
  }, [formId]);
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
