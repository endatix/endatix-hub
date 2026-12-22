"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type { LoadedSurvey } from "@/lib/survey-features/survey-design/ui";
import { parseSurveyJson } from "@/lib/survey-js";
import { readDraftAction } from "./read-draft.action";
import { saveDraftAction, type DraftSaveReply } from "./save-draft.action";

const UNREACHABLE: DraftSaveReply = {
  kind: "failed",
  message: "Could not reach the server. Your changes are not saved yet.",
};

/**
 * The draft an open designer works on: the version its canvas was read from or last saved as.
 * The survey and that version change together, only on a save or when the author loads another
 * draft. A page refresh changes neither, so a save can never overwrite a draft the author has not seen.
 */
export function useFormDraft(formId: string, opened: FormDraft) {
  const [head, setHead] = useState(opened);
  const [loaded, setLoaded] = useState<LoadedSurvey>(() => ({
    json: parseSurveyJson(opened.jsonData),
  }));
  const [conflict, setConflict] = useState<FormDraft>();
  // Publish saves and then reads the new version before React renders again.
  const latest = useRef(opened);

  const adopt = useCallback((next: FormDraft) => {
    latest.current = next;
    setHead(next);
  }, []);

  /** Saves the survey as the draft; `false` when it was not saved, which the author has been told. */
  const save = useCallback(
    async (json: object): Promise<boolean> => {
      const { version, baselineToken } = latest.current;
      const reply = await saveDraftAction(
        formId,
        { version, baselineToken },
        JSON.stringify(json),
      ).catch(() => UNREACHABLE);
      if (reply.kind === "saved") adopt(reply.head);
      if (reply.kind === "conflict") setConflict(reply.head);
      if (reply.kind === "failed") toast.error(reply.message);
      return reply.kind === "saved";
    },
    [formId, adopt],
  );

  /** Reads what publishing changed. A draft saved elsewhere meanwhile keeps this canvas on its own version. */
  const refresh = useCallback(async () => {
    const read = await readDraftAction(formId).catch(() => undefined);
    if (!read) return;
    const { hasUnpublishedChanges, activeNumber } = read;
    const isSameDraft = read.contentHash === latest.current.contentHash;
    adopt(
      isSameDraft
        ? read
        : { ...latest.current, hasUnpublishedChanges, activeNumber },
    );
  }, [formId, adopt]);

  const load = useCallback((json: object) => setLoaded({ json }), []);

  /** Settles a conflict: adopt the other version, and either load its survey or let the next save replace it. */
  const resolveConflict = useCallback(
    (choice: "keep-editing" | "mine" | "theirs") => {
      setConflict(undefined);
      if (!conflict || choice === "keep-editing") return;
      adopt(conflict);
      // A draft that does not parse opens empty, as it does with the page.
      if (choice === "theirs") load(parseSurveyJson(conflict.jsonData) ?? {});
    },
    [conflict, adopt, load],
  );

  return {
    head,
    latest,
    loaded,
    load,
    conflict,
    setConflict,
    resolveConflict,
    save,
    refresh,
  };
}

export type OpenFormDraft = ReturnType<typeof useFormDraft>;
