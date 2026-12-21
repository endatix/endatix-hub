"use client";

import { useCallback, type ReactNode } from "react";
import { DraftChecks } from "@/lib/survey-features/form-diagnostics";
import { Result } from "@/lib/result";
import { checkDraftAction } from "./check-draft.action";

/** Lets Form Diagnostics show the server's checks on this form's saved draft. */
export function FormDraftChecks({ formId, children }: Readonly<{ formId: string; children: ReactNode }>) {
  const check = useCallback(async () => {
    const result = await checkDraftAction(formId);
    return Result.isSuccess(result) ? result.value : undefined;
  }, [formId]);
  return <DraftChecks value={check}>{children}</DraftChecks>;
}
