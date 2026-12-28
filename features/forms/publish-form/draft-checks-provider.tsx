"use client";

import { useCallback, useState, type ReactNode } from "react";
import { DraftChecks } from "@/lib/survey-features/form-diagnostics/ui/draft-checks.context";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { checkDraftAction } from "./check-draft.action";

type FormDraftChecksProps = DesignerOwner & {
  allowed?: boolean;
  children: ReactNode;
};

/** Lets Form Diagnostics show the server's checks on this form's saved draft, for editors only. Mount it again for another form. */
export function FormDraftChecks({
  formId,
  scope,
  allowed,
  children,
}: Readonly<FormDraftChecksProps>) {
  // The page can be read again while another account is signed in; the designer stays the first one's.
  const [owner] = useState({ formId, scope });
  const check = useCallback(() => checkDraftAction(owner), [owner]);
  return <DraftChecks value={allowed ? check : null}>{children}</DraftChecks>;
}
