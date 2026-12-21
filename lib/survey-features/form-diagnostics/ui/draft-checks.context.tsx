"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { FormCheckReport } from "@/lib/endatix-api/forms/draft-types";
import { useOptionalSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import { draftCheckRows, type DraftChecksRead } from "../draft-check-rows";
import type { DraftCheckInputs } from "./diagnostic-checks";

/** Runs the server's checks on the form's saved draft; `undefined` when they could not run. */
export type DraftChecksPort = () => Promise<FormCheckReport | undefined>;

/** Provided by the form designer only: templates and submissions have no draft to check. */
export const DraftChecks = createContext<DraftChecksPort | null>(null);

/**
 * Reads the draft checks when the tab opens and again after each save. The server checks the saved
 * draft, so `stale` says the rows do not cover edits that are not saved yet.
 */
function useDraftChecks(): { read?: DraftChecksRead; stale: boolean } {
  const check = useContext(DraftChecks);
  const unsaved = useOptionalSurveyDesigner()?.hasUnsavedChanges ?? false;
  const [read, setRead] = useState<DraftChecksRead>({ status: "checking" });
  const checkedOnce = useRef(false);
  useEffect(() => {
    if (!check || (unsaved && checkedOnce.current)) return;
    checkedOnce.current = true;
    let current = true;
    check().then(
      report => current && setRead(report ? { status: "checked", report } : { status: "unavailable" }),
      () => current && setRead({ status: "unavailable" }),
    );
    return () => { current = false; };
  }, [check, unsaved]);
  if (!check) return { stale: false };
  return { read, stale: unsaved };
}

/** The draft-check rows for "All checks and settings"; `undefined` outside the form designer. */
export function useDraftCheckInputs(): DraftCheckInputs | undefined {
  const { read, stale } = useDraftChecks();
  return read && { rows: draftCheckRows(read), stale };
}
