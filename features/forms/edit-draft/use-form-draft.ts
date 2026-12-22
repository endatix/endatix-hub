"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import {
  sameObservation,
  type DraftObservation,
} from "@/lib/endatix-api/forms/draft-observation";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type { LoadedSurvey } from "@/lib/survey-features/survey-design/ui";
import { Result } from "@/lib/result";
import { parseSurveyJson } from "@/lib/survey-js";
import { readDraftAction } from "./read-draft.action";
import { sameSurvey } from "./same-survey";
import { saveDraftAction, type DraftSaveReply } from "./save-draft.action";

const UNREACHABLE: DraftSaveReply = {
  kind: "unconfirmed",
  message: "Could not reach the server. Your changes are not saved yet.",
};

function send(
  formId: string,
  { version, baselineToken }: FormDraft,
  jsonData: string,
): Promise<DraftSaveReply> {
  return saveDraftAction(formId, { version, baselineToken }, jsonData).catch(
    () => UNREACHABLE,
  );
}

/**
 * Saves over the draft that was read. The draft can already hold this survey, or an earlier save
 * of this designer whose reply was lost (`unconfirmed`); neither is someone else's change.
 */
async function saveOver(
  formId: string,
  draft: FormDraft,
  jsonData: string,
  unconfirmed: string[],
): Promise<DraftSaveReply> {
  const reply = await send(formId, draft, jsonData);
  if (reply.kind !== "conflict") return reply;
  const holds = (survey: string) => sameSurvey(reply.head.jsonData, survey);
  if (holds(jsonData)) return { kind: "saved", head: reply.head };
  return unconfirmed.some((lost) => holds(lost))
    ? send(formId, reply.head, jsonData)
    : reply;
}

/**
 * What a publication left of the draft this designer has. `isLive`: it made this very draft live.
 * A draft saved elsewhere meanwhile leaves this canvas on its own version, still unpublished.
 */
function afterPublication(
  own: FormDraft,
  read: Result<FormDraft> | undefined,
  isLive: boolean,
): FormDraft {
  if (!read || Result.isError(read))
    return isLive ? { ...own, hasUnpublishedChanges: false } : own;
  if (read.value.contentHash === own.contentHash) return read.value;
  const { activeNumber } = read.value;
  return { ...own, activeNumber, hasUnpublishedChanges: !isLive };
}

/**
 * The draft an open designer works on: the version its canvas was read from or last saved as.
 * The survey and that version change together, only on a save or when the author loads another
 * draft. A page refresh changes neither, so a save can never overwrite a draft the author has not seen.
 */
export function useFormDraft(formId: string, opened: FormDraft) {
  const [head, setHead] = useState(opened);
  const [loaded, setLoaded] = useState<LoadedSurvey>(() => ({
    json: parseSurveyJson(opened.jsonData) ?? {},
  }));
  const [conflict, setConflict] = useState<FormDraft>();
  // Publish saves and then reads the new version before React renders again.
  const latest = useRef(opened);
  // Saves that got no clear answer: each can still have reached the draft.
  const unconfirmed = useRef<string[]>([]);
  // One save at a time: Save, Publish and "Save my version" can overlap, and each needs the version before it.
  const saving = useRef<Promise<unknown>>(Promise.resolve());

  const adopt = useCallback((next: FormDraft) => {
    latest.current = next;
    setHead(next);
  }, []);

  const saveNow = useCallback(
    async (json: object): Promise<boolean> => {
      const jsonData = JSON.stringify(json);
      const reply = await saveOver(
        formId,
        latest.current,
        jsonData,
        unconfirmed.current,
      );
      if (reply.kind === "failed" || reply.kind === "unconfirmed") {
        if (reply.kind === "unconfirmed") unconfirmed.current.push(jsonData);
        toast.error(reply.message);
        return false;
      }
      unconfirmed.current = [];
      if (reply.kind === "conflict") setConflict(reply.head);
      else adopt(reply.head);
      return reply.kind === "saved";
    },
    [formId, adopt],
  );

  /** Saves the survey as the draft; `false` when it was not saved, which the author has been told. */
  const save = useCallback(
    (json: object): Promise<boolean> => {
      const next = saving.current.then(() => saveNow(json));
      saving.current = next.catch(() => undefined);
      return next;
    },
    [saveNow],
  );

  /** Reads what a publication changed. `published` is the draft it made live, if it did. */
  const refresh = useCallback(
    async (published: DraftObservation | undefined) => {
      const read = await readDraftAction(formId).catch(() => undefined);
      // A save can have ended during the read: only the draft that was published is live.
      const own = latest.current;
      const isLive = !!published && sameObservation(published, own);
      adopt(afterPublication(own, read, isLive));
    },
    [formId, adopt],
  );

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
