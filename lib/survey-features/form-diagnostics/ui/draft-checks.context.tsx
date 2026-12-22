"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { FormCheckReport } from "@/lib/endatix-api/forms/draft-types";
import { Result } from "@/lib/result/result";
import { useOptionalSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import { draftCheckRows, type DraftChecksRead } from "../draft-check-rows";
import type { DraftCheckInputs } from "./diagnostic-checks";

/** Runs the server's checks on the form's saved draft. */
export type DraftChecksPort = () => Promise<Result<FormCheckReport>>;

/** Provided by the form designer only: templates and submissions have no draft to check. */
export const DraftChecks = createContext<DraftChecksPort | null>(null);

/** Counts saves: each time the designer goes from unsaved changes to none. */
function useSaveCount(unsaved: boolean): number {
  const [saves, setSaves] = useState(0);
  const wasUnsaved = useRef(unsaved);
  useEffect(() => {
    if (wasUnsaved.current && !unsaved) setSaves(count => count + 1);
    wasUnsaved.current = unsaved;
  }, [unsaved]);
  return saves;
}

/**
 * Reads the draft checks when the tab opens and again after each save; an edit does not cancel a
 * check that is running. The server checks the saved draft, so `stale` says the rows do not cover
 * unsaved edits, or a save whose check has not returned yet.
 */
function useDraftChecks(): { read?: DraftChecksRead; stale: boolean } {
  const check = useContext(DraftChecks);
  const unsaved = useOptionalSurveyDesigner()?.hasUnsavedChanges ?? false;
  const saves = useSaveCount(unsaved);
  const [read, setRead] = useState<{ saves: number; value: DraftChecksRead }>({ saves: -1, value: { status: "checking" } });
  useEffect(() => {
    if (!check) return;
    let current = true;
    const settle = (value: DraftChecksRead) => current && setRead({ saves, value });
    check().then(
      result => settle(Result.isSuccess(result) ? { status: "checked", report: result.value } : { status: "unavailable", message: result.message }),
      () => settle({ status: "unavailable" }),
    );
    return () => { current = false; };
  }, [check, saves]);
  if (!check) return { stale: false };
  const behind = read.saves >= 0 && read.saves !== saves;
  return { read: read.value, stale: unsaved || behind };
}

/**
 * The draft-check rows for "All checks and settings" (`inputs` is `undefined` outside the form
 * designer) and how many of them need review, for the Diagnostics headline.
 */
export function useDraftCheckInputs(): { inputs?: DraftCheckInputs; review: number } {
  const { read, stale } = useDraftChecks();
  if (!read) return { review: 0 };
  const rows = draftCheckRows(read);
  return { inputs: { rows, stale }, review: rows.filter(([, , status]) => status === "Needs review").length };
}
