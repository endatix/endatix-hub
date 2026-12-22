"use client";

import { useState } from "react";
import type { FormShare } from "@/features/forms/share-form";
import { ShareDialog } from "@/features/forms/ui/share-dialog";
import { NoSubmissionsEmptyState } from "./submissions-empty-state";

type ShareFormEmptyStateProps = { formId: string; share: FormShare };

/** A form nobody answered yet, with a way to share it. */
export function ShareFormEmptyState({
  formId,
  share,
}: Readonly<ShareFormEmptyStateProps>) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <NoSubmissionsEmptyState onShareForm={() => setIsOpen(true)} />
      <ShareDialog
        formId={formId}
        share={share}
        open={isOpen}
        onOpenChange={setIsOpen}
      />
    </>
  );
}
