"use client";

import { useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ConfirmWordField } from "../../ui/confirm-word-field";

const WORD = "Terms";

export function RequireDialog({
  pending,
  onConfirm,
  onCancel,
}: Readonly<{
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}>) {
  const [word, setWord] = useState("");
  return (
    <AlertDialog open onOpenChange={(open) => !open && !pending && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Require Terms?</AlertDialogTitle>
          <AlertDialogDescription>
            People who sign up or are invited must agree to the Terms, in every
            organization. Admins of existing organizations see a banner. Nobody
            else is blocked.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ConfirmWordField
          word={WORD}
          value={word}
          disabled={pending}
          onChange={setWord}
        />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button
            type="button"
            disabled={pending || word.trim() !== WORD}
            onClick={onConfirm}
          >
            Require Terms
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
