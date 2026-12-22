"use client";

import { useCallback, type ReactNode } from "react";
import { DraftChecks } from "@/lib/survey-features/form-diagnostics/ui/draft-checks.context";
import { checkDraftAction } from "./check-draft.action";

type FormDraftChecksProps = {
  formId: string;
  allowed?: boolean;
  children: ReactNode;
};

/** Lets Form Diagnostics show the server's checks on this form's saved draft, for editors only. */
export function FormDraftChecks({
  formId,
  allowed,
  children,
}: Readonly<FormDraftChecksProps>) {
  const check = useCallback(() => checkDraftAction(formId), [formId]);
  return <DraftChecks value={allowed ? check : null}>{children}</DraftChecks>;
}
